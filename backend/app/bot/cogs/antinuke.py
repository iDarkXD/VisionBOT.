"""Wick-style Anti-Nuke cog monitoring destructive staff/bot actions in Discord."""

from __future__ import annotations

import contextlib
import logging
import time
from collections import deque
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

import discord
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.settings_cache import (
    get_cached_guild_settings,
    invalidate_cached_guild_settings,
    set_cached_guild_settings,
)
from app.db.models import AuditLog, Guild
from app.db.repository import ensure_guild
from app.schemas.jobs import AntiNukeSettingsSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.antinuke")

_DANGEROUS_PERMISSION_ATTRS: tuple[str, ...] = (
    "administrator",
    "ban_members",
    "kick_members",
    "manage_guild",
    "manage_roles",
    "manage_channels",
    "manage_webhooks",
)


def has_dangerous_permission_escalation(
    before: discord.Permissions,
    after: discord.Permissions,
) -> list[str]:
    """Return names of dangerous permissions newly enabled on a role."""
    return [
        attr
        for attr in _DANGEROUS_PERMISSION_ATTRS
        if not getattr(before, attr, False) and getattr(after, attr, False)
    ]


class AntiNukeCog(commands.Cog):
    """Wick-style Anti-Nuke guardian for channel/role nukes, bans, webhooks, and rogue bots."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot
        self._action_windows: dict[tuple[int, int, str], deque[float]] = {}

    async def get_antinuke_settings(self, guild_id: int) -> AntiNukeSettingsSchema:
        """Load and validate guilds.settings['antinuke'] with Redis cache."""
        redis = getattr(self.bot, "redis", None)
        cached = await get_cached_guild_settings(redis, guild_id)
        if cached is not None:
            raw = cached.get("antinuke")
            if isinstance(raw, dict):
                try:
                    return AntiNukeSettingsSchema.model_validate(raw)
                except ValidationError:
                    pass
            return AntiNukeSettingsSchema()

        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return AntiNukeSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    await set_cached_guild_settings(redis, guild_id, {})
                    return AntiNukeSettingsSchema()
                await set_cached_guild_settings(redis, guild_id, db_guild.settings)
                raw = db_guild.settings.get("antinuke")
                if not isinstance(raw, dict):
                    return AntiNukeSettingsSchema()
                return AntiNukeSettingsSchema.model_validate(raw)
        except (SQLAlchemyError, ValidationError) as exc:
            logger.error("Failed to load antinuke settings for guild %s: %s", guild_id, exc)
            return AntiNukeSettingsSchema()

    def is_trusted_actor(
        self,
        guild: discord.Guild,
        actor: discord.abc.User | discord.Member | None,
        settings: AntiNukeSettingsSchema,
    ) -> bool:
        """Return True if actor is guild owner, this bot, or in Wick trusted lists."""
        if actor is None:
            return True
        bot_user = getattr(self.bot, "user", None)
        if actor.id == guild.owner_id or (bot_user is not None and actor.id == bot_user.id):
            return True
        if actor.id in set(settings.trusted_user_ids) or actor.id in set(settings.trusted_bot_ids):
            return True
        if isinstance(actor, discord.Member):
            trusted_roles = set(settings.trusted_role_ids)
            if any(role.id in trusted_roles for role in actor.roles):
                return True
        return False

    def record_nuke_action(
        self,
        guild_id: int,
        actor_id: int,
        bucket: str,
        limit: int,
        window_seconds: int,
        *,
        now_monotonic: float | None = None,
    ) -> tuple[bool, int]:
        """Track per-actor destructive actions within window_seconds."""
        ts = now_monotonic if now_monotonic is not None else time.monotonic()
        key = (guild_id, actor_id, bucket)
        window = self._action_windows.setdefault(key, deque())
        while window and ts - window[0] > window_seconds:
            window.popleft()
        window.append(ts)
        return len(window) >= limit, len(window)

    async def _find_recent_actor(
        self,
        guild: discord.Guild,
        action: discord.AuditLogAction,
        target_id: int | None = None,
    ) -> discord.abc.User | discord.Member | None:
        """Resolve recent audit log actor without crashing when missing audit permissions."""
        cutoff = datetime.now(UTC) - timedelta(seconds=12)
        try:
            async for entry in guild.audit_logs(limit=4, action=action):
                if entry.created_at < cutoff:
                    continue
                if target_id is not None and getattr(entry.target, "id", None) != target_id:
                    continue
                return entry.user
        except (discord.Forbidden, discord.HTTPException):
            return None
        return None

    async def _record_audit_and_alert(
        self,
        *,
        guild: discord.Guild,
        actor_id: int,
        status: str,
        summary: str,
        details: dict[str, Any],
        settings: AntiNukeSettingsSchema,
    ) -> None:
        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is not None:
            try:
                async with session_factory.begin() as session:
                    await ensure_guild(
                        session,
                        guild_id=guild.id,
                        name=guild.name,
                        icon_hash=guild.icon.key if guild.icon is not None else None,
                    )
                    if settings.auto_panic_on_nuke:
                        db_guild = await session.get(Guild, guild.id)
                        if db_guild is not None:
                            current = (
                                dict(db_guild.settings)
                                if isinstance(db_guild.settings, dict)
                                else {}
                            )
                            antiraid = (
                                dict(current.get("antiraid", {}))
                                if isinstance(current.get("antiraid"), dict)
                                else {}
                            )
                            antiraid["panic_active"] = True
                            current["antiraid"] = antiraid
                            db_guild.settings = current
                    session.add(
                        AuditLog(
                            guild_id=guild.id,
                            actor_id=actor_id,
                            action="antinuke_triggered",
                            status=status,
                            summary=summary,
                            details=details,
                        )
                    )
                if settings.auto_panic_on_nuke:
                    await invalidate_cached_guild_settings(
                        getattr(self.bot, "redis", None), guild.id
                    )
            except SQLAlchemyError as exc:
                logger.error(
                    "Failed to persist anti-nuke audit log for guild %s: %s", guild.id, exc
                )

        if settings.log_channel_id is not None:
            target = guild.get_channel(settings.log_channel_id)
            if isinstance(target, discord.TextChannel):
                embed = discord.Embed(
                    title="VisionBOT Anti-Nuke Alert",
                    description=summary,
                    color=discord.Color.dark_red(),
                )
                with contextlib.suppress(discord.Forbidden, discord.HTTPException):
                    await target.send(embed=embed)

    async def _punish_actor(
        self,
        *,
        guild: discord.Guild,
        actor_id: int,
        trigger: str,
        settings: AntiNukeSettingsSchema,
    ) -> None:
        member = guild.get_member(actor_id)
        enforced = False
        reason = f"VisionBOT Anti-Nuke: {trigger}"

        if member is not None and settings.punishment in {"strip_roles", "quarantine"}:
            bot_top = guild.me.top_role if getattr(guild, "me", None) is not None else None
            strip_roles = [
                r
                for r in member.roles
                if not r.is_default() and not r.managed and (bot_top is None or r < bot_top)
            ]
            try:
                if strip_roles:
                    await member.remove_roles(*strip_roles, reason=reason)
                    enforced = True
                if settings.punishment == "quarantine" and settings.quarantine_role_id is not None:
                    q_role = guild.get_role(settings.quarantine_role_id)
                    if q_role is not None:
                        await member.add_roles(q_role, reason=reason)
                        enforced = True
            except (discord.Forbidden, discord.HTTPException) as exc:
                logger.warning("Anti-nuke role strip failed for %s: %s", actor_id, exc)
        elif member is not None and settings.punishment == "kick":
            try:
                await member.kick(reason=reason)
                enforced = True
            except (discord.Forbidden, discord.HTTPException):
                pass
        elif settings.punishment == "ban":
            try:
                await guild.ban(
                    discord.Object(id=actor_id), reason=reason, delete_message_seconds=0
                )
                enforced = True
            except (discord.Forbidden, discord.HTTPException):
                pass

        summary = (
            f"Anti-Nuke triggered ({trigger}) against actor `{actor_id}` — "
            f"punishment=`{settings.punishment}` (enforced={enforced})."
        )
        await self._record_audit_and_alert(
            guild=guild,
            actor_id=actor_id,
            status="enforced" if enforced else "alert",
            summary=summary,
            details={
                "trigger": trigger,
                "punishment": settings.punishment,
                "enforced": enforced,
            },
            settings=settings,
        )

    async def _handle_threshold_event(
        self,
        *,
        guild: discord.Guild,
        audit_action: discord.AuditLogAction,
        bucket: str,
        limit: int,
        target_id: int | None = None,
    ) -> None:
        settings = await self.get_antinuke_settings(guild.id)
        if not settings.enabled:
            return
        actor = await self._find_recent_actor(guild, audit_action, target_id=target_id)
        if actor is None or self.is_trusted_actor(guild, actor, settings):
            return
        exceeded, count = self.record_nuke_action(
            guild.id,
            actor.id,
            bucket,
            limit,
            settings.window_seconds,
        )
        if exceeded:
            await self._punish_actor(
                guild=guild,
                actor_id=actor.id,
                trigger=f"{bucket}:{count}/{settings.window_seconds}s",
                settings=settings,
            )

    @commands.Cog.listener()
    async def on_guild_channel_delete(self, channel: discord.abc.GuildChannel) -> None:
        settings = await self.get_antinuke_settings(channel.guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=channel.guild,
                audit_action=discord.AuditLogAction.channel_delete,
                bucket="channel_delete",
                limit=settings.max_channel_deletes,
                target_id=channel.id,
            )

    @commands.Cog.listener()
    async def on_guild_channel_create(self, channel: discord.abc.GuildChannel) -> None:
        settings = await self.get_antinuke_settings(channel.guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=channel.guild,
                audit_action=discord.AuditLogAction.channel_create,
                bucket="channel_create",
                limit=settings.max_channel_creates,
                target_id=channel.id,
            )

    @commands.Cog.listener()
    async def on_guild_role_delete(self, role: discord.Role) -> None:
        settings = await self.get_antinuke_settings(role.guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=role.guild,
                audit_action=discord.AuditLogAction.role_delete,
                bucket="role_delete",
                limit=settings.max_role_deletes,
                target_id=role.id,
            )

    @commands.Cog.listener()
    async def on_guild_role_update(self, before: discord.Role, after: discord.Role) -> None:
        settings = await self.get_antinuke_settings(after.guild.id)
        if not (settings.enabled and settings.block_dangerous_role_grants):
            return
        escalated = has_dangerous_permission_escalation(before.permissions, after.permissions)
        if not escalated:
            return
        actor = await self._find_recent_actor(
            after.guild, discord.AuditLogAction.role_update, target_id=after.id
        )
        if actor is None or self.is_trusted_actor(after.guild, actor, settings):
            return
        with contextlib.suppress(discord.Forbidden, discord.HTTPException):
            await after.edit(
                permissions=before.permissions,
                reason=f"VisionBOT Anti-Nuke: reverted dangerous perms ({', '.join(escalated)})",
            )
        await self._punish_actor(
            guild=after.guild,
            actor_id=actor.id,
            trigger=f"dangerous_role_grant:{','.join(escalated)}",
            settings=settings,
        )

    @commands.Cog.listener()
    async def on_member_ban(
        self, guild: discord.Guild, user: discord.User | discord.Member
    ) -> None:
        settings = await self.get_antinuke_settings(guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=guild,
                audit_action=discord.AuditLogAction.ban,
                bucket="member_ban",
                limit=settings.max_bans,
                target_id=user.id,
            )

    @commands.Cog.listener()
    async def on_member_remove(self, member: discord.Member) -> None:
        settings = await self.get_antinuke_settings(member.guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=member.guild,
                audit_action=discord.AuditLogAction.kick,
                bucket="member_kick",
                limit=settings.max_kicks,
                target_id=member.id,
            )

    @commands.Cog.listener()
    async def on_webhooks_update(self, channel: discord.abc.GuildChannel) -> None:
        settings = await self.get_antinuke_settings(channel.guild.id)
        if settings.enabled:
            await self._handle_threshold_event(
                guild=channel.guild,
                audit_action=discord.AuditLogAction.webhook_create,
                bucket="webhook_create",
                limit=settings.max_webhooks,
            )

    @commands.Cog.listener()
    async def on_member_join(self, member: discord.Member) -> None:
        """Kick unauthorized bots and punish untrusted actors who added them."""
        if not member.bot:
            return
        guild = member.guild
        settings = await self.get_antinuke_settings(guild.id)
        if not (settings.enabled and settings.block_unauthorized_bots):
            return
        if member.id in set(settings.trusted_bot_ids):
            return
        adder = await self._find_recent_actor(
            guild, discord.AuditLogAction.bot_add, target_id=member.id
        )
        if adder is not None and self.is_trusted_actor(guild, adder, settings):
            return
        with contextlib.suppress(discord.Forbidden, discord.HTTPException):
            await member.kick(reason="VisionBOT Anti-Nuke: unauthorized bot blocked")
        if adder is not None:
            await self._punish_actor(
                guild=guild,
                actor_id=adder.id,
                trigger=f"unauthorized_bot:{member.id}",
                settings=settings,
            )


async def setup(bot: VisionBotClient) -> None:
    """Register AntiNukeCog on the bot."""
    await bot.add_cog(AntiNukeCog(bot))
