"""Dynamic anti-raid protection cog governed by guilds.settings['antiraid'] in PostgreSQL."""

from __future__ import annotations

import logging
import re
import time
from collections import deque
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

import discord
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.settings_cache import get_cached_guild_settings, set_cached_guild_settings
from app.db.models import AuditLog, Guild
from app.db.repository import ensure_guild
from app.schemas.jobs import AntiRaidSettingsSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.antiraid")


class AntiRaidCog(commands.Cog):
    """Real-time join burst and suspicious account defense driven by guilds.settings['antiraid']."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot
        self._join_windows: dict[int, deque[tuple[float, int]]] = {}
        self._clone_windows: dict[int, deque[tuple[float, str]]] = {}
        self._last_lockdown_at: dict[int, float] = {}

    async def get_antiraid_settings(self, guild_id: int) -> AntiRaidSettingsSchema:
        """Load and validate guilds.settings['antiraid'] with short-TTL Redis caching."""
        redis = getattr(self.bot, "redis", None)
        cached = await get_cached_guild_settings(redis, guild_id)
        if cached is not None:
            raw = cached.get("antiraid")
            if isinstance(raw, dict):
                try:
                    return AntiRaidSettingsSchema.model_validate(raw)
                except ValidationError:
                    pass
            return AntiRaidSettingsSchema()

        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return AntiRaidSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    await set_cached_guild_settings(redis, guild_id, {})
                    return AntiRaidSettingsSchema()
                await set_cached_guild_settings(redis, guild_id, db_guild.settings)
                raw = db_guild.settings.get("antiraid")
                if not isinstance(raw, dict):
                    return AntiRaidSettingsSchema()
                return AntiRaidSettingsSchema.model_validate(raw)
        except (SQLAlchemyError, ValidationError) as exc:
            logger.error(
                "Failed to load antiraid settings for guild %s: %s",
                guild_id,
                exc,
                extra={"guild_id": guild_id},
            )
            return AntiRaidSettingsSchema()

    async def _record_audit(
        self,
        *,
        guild: discord.Guild,
        actor_id: int,
        status: str,
        summary: str,
        details: dict[str, Any],
    ) -> None:
        """Persist an anti-raid event in PostgreSQL audit_logs."""
        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return
        try:
            async with session_factory.begin() as session:
                await ensure_guild(
                    session,
                    guild_id=guild.id,
                    name=guild.name,
                    icon_hash=guild.icon.key if guild.icon is not None else None,
                )
                session.add(
                    AuditLog(
                        guild_id=guild.id,
                        actor_id=actor_id,
                        action="antiraid_triggered",
                        status=status,
                        summary=summary,
                        details=details,
                    )
                )
        except SQLAlchemyError as exc:
            logger.error("Failed to persist anti-raid audit log for guild %s: %s", guild.id, exc)

    def evaluate_join_security(
        self,
        guild_id: int,
        member_id: int,
        username: str,
        has_avatar: bool,
        account_created_at: datetime,
        settings: AntiRaidSettingsSchema,
        *,
        now_monotonic: float | None = None,
        now_utc: datetime | None = None,
    ) -> tuple[bool, bool, bool, bool, int]:
        """Evaluate join burst, account age, missing avatar, and clone prefixes."""
        ts = now_monotonic if now_monotonic is not None else time.monotonic()
        window = self._join_windows.setdefault(guild_id, deque())
        while window and ts - window[0][0] > settings.join_window_seconds:
            window.popleft()
        window.append((ts, member_id))

        join_burst = len(window) >= settings.join_threshold
        young_account = False
        if settings.min_account_age_hours > 0:
            reference_now = now_utc or datetime.now(UTC)
            created = (
                account_created_at.replace(tzinfo=UTC)
                if account_created_at.tzinfo is None
                else account_created_at.astimezone(UTC)
            )
            age_hours = (reference_now - created).total_seconds() / 3600.0
            young_account = age_hours < settings.min_account_age_hours

        no_avatar = settings.block_no_avatar and not has_avatar

        clone_burst = False
        if settings.detect_username_clones:
            prefix = re.sub(r"[^a-z]", "", username.lower())[:5]
            clone_win = self._clone_windows.setdefault(guild_id, deque())
            while clone_win and ts - clone_win[0][0] > settings.join_window_seconds:
                clone_win.popleft()
            if len(prefix) >= 3:
                clone_win.append((ts, prefix))
                clone_count = sum(1 for _, p in clone_win if p == prefix)
                clone_burst = clone_count >= settings.clone_threshold

        return join_burst, young_account, no_avatar, clone_burst, len(window)

    def record_join_and_evaluate(
        self,
        guild_id: int,
        member_id: int,
        account_created_at: datetime,
        settings: AntiRaidSettingsSchema,
        *,
        now_monotonic: float | None = None,
        now_utc: datetime | None = None,
    ) -> tuple[bool, bool, int]:
        """Record a join event and return (join_burst, young_account, window_count)."""
        join_burst, young_account, _, _, count = self.evaluate_join_security(
            guild_id,
            member_id,
            "",
            True,
            account_created_at,
            settings,
            now_monotonic=now_monotonic,
            now_utc=now_utc,
        )
        return join_burst, young_account, count

    @commands.Cog.listener()
    async def on_member_join(self, member: discord.Member) -> None:
        """Detect raid bursts, young/no-avatar/clone accounts and apply configured defense."""
        if member.bot:
            return
        guild = member.guild
        settings = await self.get_antiraid_settings(guild.id)
        if not settings.enabled:
            return
        exempt_ids = set(settings.exempt_role_ids)
        if any(role.id in exempt_ids for role in member.roles):
            return

        join_burst, young_account, no_avatar, clone_burst, window_count = (
            self.evaluate_join_security(
                guild.id,
                member.id,
                member.name,
                member.avatar is not None,
                member.created_at,
                settings,
            )
        )
        if not (join_burst or young_account or no_avatar or clone_burst):
            return

        reasons: list[str] = []
        if join_burst:
            reasons.append(f"join_burst:{window_count}/{settings.join_window_seconds}s")
        if young_account:
            reasons.append(f"young_account:<{settings.min_account_age_hours}h")
        if no_avatar:
            reasons.append("no_avatar")
        if clone_burst:
            reasons.append("username_clones")
        reason_str = ", ".join(reasons)

        enforced = False
        if settings.action == "quarantine" and settings.quarantine_role_id is not None:
            q_role = guild.get_role(settings.quarantine_role_id)
            if q_role is not None:
                try:
                    await member.add_roles(q_role, reason=f"VisionBOT Anti-Raid ({reason_str})")
                    enforced = True
                except (discord.Forbidden, discord.HTTPException) as exc:
                    logger.warning(
                        "Anti-raid quarantine failed for %s in guild %s: %s",
                        member.id,
                        guild.id,
                        exc,
                    )
        elif settings.action == "kick":
            try:
                await member.kick(reason=f"VisionBOT Anti-Raid ({reason_str})")
                enforced = True
            except (discord.Forbidden, discord.HTTPException) as exc:
                logger.warning(
                    "Anti-raid kick failed for %s in guild %s: %s", member.id, guild.id, exc
                )
        elif settings.action == "ban":
            try:
                await member.ban(
                    reason=f"VisionBOT Anti-Raid ({reason_str})",
                    delete_message_seconds=0,
                )
                enforced = True
            except (discord.Forbidden, discord.HTTPException) as exc:
                logger.warning(
                    "Anti-raid ban failed for %s in guild %s: %s", member.id, guild.id, exc
                )
        elif settings.action == "lockdown" and settings.lockdown_slowmode_seconds > 0:
            now_mono = time.monotonic()
            last_lock = self._last_lockdown_at.get(guild.id, 0.0)
            if now_mono - last_lock >= 30.0:
                self._last_lockdown_at[guild.id] = now_mono
                for channel in guild.text_channels[:15]:
                    if channel.id == settings.log_channel_id:
                        continue
                    try:
                        if channel.slowmode_delay < settings.lockdown_slowmode_seconds:
                            await channel.edit(
                                slowmode_delay=settings.lockdown_slowmode_seconds,
                                reason=f"VisionBOT Anti-Raid lockdown ({reason_str})",
                            )
                            enforced = True
                    except (discord.Forbidden, discord.HTTPException):
                        continue

        summary = (
            f"Anti-Raid triggered ({reason_str}) on `{member}` (`{member.id}`) — "
            f"action=`{settings.action}` (enforced={enforced})."
        )
        await self._record_audit(
            guild=guild,
            actor_id=member.id,
            status="enforced" if enforced else "alert",
            summary=summary,
            details={
                "member_id": member.id,
                "action": settings.action,
                "join_burst": join_burst,
                "young_account": young_account,
                "window_count": window_count,
                "enforced": enforced,
            },
        )

        if settings.log_channel_id is not None:
            target = guild.get_channel(settings.log_channel_id)
            if isinstance(target, discord.TextChannel):
                embed = discord.Embed(
                    title="VisionBOT Anti-Raid Alert",
                    description=summary,
                    color=discord.Color.dark_red(),
                )
                try:
                    await target.send(embed=embed)
                except (discord.Forbidden, discord.HTTPException) as exc:
                    logger.warning(
                        "Failed to send anti-raid alert to channel %s in guild %s: %s",
                        settings.log_channel_id,
                        guild.id,
                        exc,
                    )


async def setup(bot: VisionBotClient) -> None:
    """Register AntiRaidCog on the bot."""
    await bot.add_cog(AntiRaidCog(bot))
