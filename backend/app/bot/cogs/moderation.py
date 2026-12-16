"""Dynamic moderation cog governed by guilds.settings['moderation'] in PostgreSQL."""

from __future__ import annotations

import contextlib
import logging
import re
import time
import unicodedata
from collections import deque
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

import discord
from discord import app_commands
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from app.core.settings_cache import get_cached_guild_settings, set_cached_guild_settings
from app.db.models import AuditLog, Guild, ModerationCase
from app.db.repository import ensure_guild
from app.schemas.jobs import ModerationSettingsSchema, StrikeEscalationRuleSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.moderation")

_INVITE_RE = re.compile(
    r"(?:https?://)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com/invite)/[A-Za-z0-9-]+",
    re.IGNORECASE,
)
_URL_RE = re.compile(r"https?://([A-Za-z0-9.-]+)(?::\d+)?(?:/[^\s]*)?", re.IGNORECASE)
_CUSTOM_EMOJI_RE = re.compile(r"<a?:[A-Za-z0-9_]{1,32}:\d{15,22}>")
_UNICODE_EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
_ZALGO_RE = re.compile(r"[\u0300-\u036f]{4,}")

_URL_SHORTENERS = frozenset(
    {
        "bit.ly",
        "tinyurl.com",
        "t.co",
        "is.gd",
        "cutt.ly",
        "rb.gy",
        "shorturl.at",
        "tiny.cc",
        "ow.ly",
        "goo.gl",
    }
)
_PHISHING_HOST_HINTS = (
    "dlscord",
    "discorcl",
    "discrod",
    "discord-nitro",
    "nitro-gift",
    "steamcommunnity",
    "steancommunity",
    "steamcommunity-gift",
)
_LEET_MAP = str.maketrans(
    {
        "0": "o",
        "1": "i",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "@": "a",
        "$": "s",
        "!": "i",
    }
)


def _normalize_leet_ascii(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    ascii_ish = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return ascii_ish.lower().translate(_LEET_MAP)


def normalize_for_evasion(text: str) -> str:
    """Normalize accents, leetspeak, and obfuscation separators for anti-evasion matching."""
    return re.sub(r"[^a-z0-9]+", "", _normalize_leet_ascii(text))


def normalize_evasion_tokens(text: str) -> str:
    """Normalize leetspeak and punctuation inside tokens while preserving word boundaries."""
    leet = _normalize_leet_ascii(text)
    de_dotted = re.sub(r"(?<=[a-z0-9])[._*\-]+(?=[a-z0-9])", "", leet)
    return re.sub(r"[^a-z0-9\s]+", " ", de_dotted)


class ModerationCog(commands.Cog):
    """Dynamic auto-moderation, case ledger, and escalation driven by settings['moderation']."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot
        self._message_windows: dict[tuple[int, int], deque[float]] = {}
        self._recent_contents: dict[tuple[int, int], deque[tuple[float, str]]] = {}

    async def get_moderation_settings(self, guild_id: int) -> ModerationSettingsSchema:
        """Load and validate guilds.settings['moderation'] with short-TTL Redis caching."""
        redis = getattr(self.bot, "redis", None)
        cached = await get_cached_guild_settings(redis, guild_id)
        if cached is not None:
            raw_mod = cached.get("moderation")
            if isinstance(raw_mod, dict):
                try:
                    return ModerationSettingsSchema.model_validate(raw_mod)
                except ValidationError:
                    pass
            return ModerationSettingsSchema()

        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return ModerationSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    await set_cached_guild_settings(redis, guild_id, {})
                    return ModerationSettingsSchema()
                await set_cached_guild_settings(redis, guild_id, db_guild.settings)
                raw_mod = db_guild.settings.get("moderation")
                if not isinstance(raw_mod, dict):
                    return ModerationSettingsSchema()
                return ModerationSettingsSchema.model_validate(raw_mod)
        except (SQLAlchemyError, ValidationError) as exc:
            logger.error(
                "Failed to load moderation settings for guild %s: %s",
                guild_id,
                exc,
                extra={"guild_id": guild_id},
            )
            return ModerationSettingsSchema()

    async def _record_audit(
        self,
        *,
        guild: discord.Guild,
        actor_id: int | None,
        action: str,
        status: str,
        summary: str,
        details: dict[str, Any],
    ) -> None:
        """Persist moderation event to PostgreSQL audit_logs."""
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
                        action=action,
                        status=status,
                        summary=summary,
                        details=details,
                    )
                )
        except SQLAlchemyError as exc:
            logger.error("Failed to persist moderation audit log for guild %s: %s", guild.id, exc)

    @staticmethod
    def _is_exempt(member: discord.Member, settings: ModerationSettingsSchema) -> bool:
        """Return True if member has Administrator/Manage Messages or an exempt role."""
        perms = member.guild_permissions
        if perms.administrator or perms.manage_messages:
            return True
        exempt_ids = set(settings.exempt_role_ids)
        return any(role.id in exempt_ids for role in member.roles)

    @staticmethod
    def _match_word_list(
        content: str,
        lowered: str,
        evasion_tokens: str,
        evasion_compact: str,
        words: Sequence[str],
        *,
        anti_evasion: bool,
        prefix: str,
    ) -> str | None:
        for word in words:
            cleaned = word.strip().lower()
            if not cleaned:
                continue
            if any(ch.isalnum() for ch in cleaned):
                if re.search(rf"(?<!\w){re.escape(cleaned)}(?!\w)", lowered):
                    return f"{prefix}:{cleaned}"
                if anti_evasion:
                    norm_word = normalize_for_evasion(cleaned)
                    if not norm_word:
                        continue
                    if re.search(rf"(?<!\w){re.escape(norm_word)}(?!\w)", evasion_tokens):
                        return f"{prefix}_evasion:{cleaned}"
                    if len(norm_word) >= 6 and norm_word in evasion_compact:
                        return f"{prefix}_evasion:{cleaned}"
            elif cleaned in lowered:
                return f"{prefix}:{cleaned}"
        return None

    @classmethod
    def detect_violation(
        cls,
        content: str,
        mention_count: int,
        settings: ModerationSettingsSchema,
        *,
        attachment_names: Sequence[str] = (),
    ) -> str | None:
        """Evaluate message content and attachments against dynamic moderation rules."""
        lowered = content.lower()
        anti_evasion = getattr(settings, "anti_evasion_enabled", True)
        evasion_tokens = normalize_evasion_tokens(content) if anti_evasion else ""
        evasion_compact = normalize_for_evasion(content) if anti_evasion else ""

        severe = getattr(settings, "severe_blocked_words", [])
        hit = cls._match_word_list(
            content,
            lowered,
            evasion_tokens,
            evasion_compact,
            severe,
            anti_evasion=anti_evasion,
            prefix="severe_word",
        )
        if hit:
            return hit

        hit = cls._match_word_list(
            content,
            lowered,
            evasion_tokens,
            evasion_compact,
            settings.blocked_words,
            anti_evasion=anti_evasion,
            prefix="blocked_word",
        )
        if hit:
            return hit

        blocked_exts = {
            ext.strip().lower().lstrip(".")
            for ext in getattr(settings, "blocked_file_extensions", [])
            if ext.strip()
        }
        if blocked_exts and attachment_names:
            for filename in attachment_names:
                ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
                if ext and ext in blocked_exts:
                    return f"blocked_attachment:.{ext}"

        if settings.block_invites and _INVITE_RE.search(content):
            return "discord_invite"

        allowed = {
            domain.strip().lower().lstrip(".")
            for domain in settings.allowed_link_domains
            if domain.strip()
        }
        for match in _URL_RE.finditer(content):
            host = match.group(1).lower().rstrip(".")
            if getattr(settings, "block_phishing_domains", False) and any(
                hint in host for hint in _PHISHING_HOST_HINTS
            ):
                return f"phishing_link:{host}"
            if getattr(settings, "block_url_shorteners", False) and host in _URL_SHORTENERS:
                return f"url_shortener:{host}"
            if settings.block_links and not any(
                host == d or host.endswith(f".{d}") for d in allowed
            ):
                return f"disallowed_link:{host}"

        if settings.max_mentions > 0 and mention_count > settings.max_mentions:
            return f"mention_spam:{mention_count}>{settings.max_mentions}"

        max_caps = getattr(settings, "max_caps_percent", 0)
        if max_caps > 0:
            letters = [ch for ch in content if ch.isalpha()]
            if len(letters) >= 15:
                upper_pct = int((sum(1 for ch in letters if ch.isupper()) * 100) / len(letters))
                if upper_pct > max_caps:
                    return f"caps_spam:{upper_pct}%>{max_caps}%"

        max_emojis = getattr(settings, "max_emojis", 0)
        if max_emojis > 0:
            emoji_count = len(_CUSTOM_EMOJI_RE.findall(content)) + len(
                _UNICODE_EMOJI_RE.findall(content)
            )
            if emoji_count > max_emojis:
                return f"emoji_spam:{emoji_count}>{max_emojis}"

        max_newlines = getattr(settings, "max_newlines", 0)
        if max_newlines > 0:
            newline_count = content.count("\n")
            if newline_count > max_newlines:
                return f"newline_spam:{newline_count}>{max_newlines}"

        if getattr(settings, "block_zalgo", False) and _ZALGO_RE.search(content):
            return "zalgo_text"

        return None

    def _detect_spam_flood(
        self,
        guild_id: int,
        author_id: int,
        settings: ModerationSettingsSchema,
        *,
        content: str = "",
    ) -> str | None:
        """Track per-member message frequency and repeated duplicate text."""
        now = time.monotonic()
        key = (guild_id, author_id)

        if getattr(settings, "block_duplicate_messages", False) and len(content.strip()) >= 6:
            norm = content.strip().lower()
            recent = self._recent_contents.setdefault(key, deque())
            while recent and now - recent[0][0] > 20.0:
                recent.popleft()
            recent.append((now, norm))
            if sum(1 for _, body in recent if body == norm) >= 3:
                recent.clear()
                return "duplicate_spam"

        if settings.spam_max_messages <= 0:
            return None
        window = self._message_windows.setdefault(key, deque())
        while window and now - window[0] > settings.spam_window_seconds:
            window.popleft()
        window.append(now)
        if len(window) > settings.spam_max_messages:
            count = len(window)
            window.clear()
            return f"spam_flood:{count}>{settings.spam_max_messages}"
        return None

    @staticmethod
    def _pick_rule_action(violation: str, settings: ModerationSettingsSchema) -> str:
        if violation.startswith(("blocked_word", "severe_word")):
            return getattr(settings, "word_action", "delete_warn")
        if violation.startswith(("discord_invite", "disallowed_link", "url_shortener", "phishing")):
            return getattr(settings, "link_action", "delete_warn")
        return getattr(settings, "spam_action", "delete_warn")

    @staticmethod
    def _select_escalation_rule(
        total_strikes: int,
        rules: Sequence[StrikeEscalationRuleSchema],
    ) -> StrikeEscalationRuleSchema | None:
        matching = [rule for rule in rules if total_strikes >= rule.threshold]
        if not matching:
            return None
        return max(matching, key=lambda rule: rule.threshold)

    async def _resolve_quarantine_role_id(self, guild_id: int) -> int | None:
        """Read configured Quarantine role ID from Redis cache or PostgreSQL."""
        redis = getattr(self.bot, "redis", None)
        cached = await get_cached_guild_settings(redis, guild_id)
        data = cached
        if data is None:
            session_factory = getattr(self.bot, "session_factory", None)
            if session_factory is None:
                return None
            try:
                async with session_factory() as session:
                    db_guild = await session.get(Guild, guild_id)
                    data = (
                        db_guild.settings
                        if db_guild is not None and isinstance(db_guild.settings, dict)
                        else {}
                    )
            except SQLAlchemyError:
                return None
        for section_key in ("antiraid", "antinuke"):
            section = data.get(section_key) if isinstance(data, dict) else None
            if isinstance(section, dict) and section.get("quarantine_role_id"):
                try:
                    return int(section["quarantine_role_id"])
                except (TypeError, ValueError):
                    continue
        return None

    async def _apply_quarantine(
        self,
        *,
        guild: discord.Guild,
        member: discord.Member,
        reason: str,
    ) -> bool:
        q_role_id = await self._resolve_quarantine_role_id(guild.id)
        if q_role_id is None:
            return False
        q_role = guild.get_role(q_role_id)
        if q_role is None:
            return False
        try:
            await member.add_roles(q_role, reason=reason)
            return True
        except (discord.Forbidden, discord.HTTPException) as exc:
            logger.warning(
                "Failed quarantine on member %s in guild %s: %s", member.id, guild.id, exc
            )
            return False

    async def _record_case_and_maybe_escalate(
        self,
        *,
        guild: discord.Guild,
        member: discord.Member,
        violation: str,
        rule_action: str,
        settings: ModerationSettingsSchema,
    ) -> tuple[int | None, str | None]:
        """Persist a numbered ModerationCase and return (case_number, escalated_action)."""
        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return None, None

        now_utc = datetime.now(UTC)
        expiry_days = getattr(settings, "strike_expiry_days", 30)
        expires_at = now_utc + timedelta(days=expiry_days)
        strikes_to_add = 0 if rule_action in {"log", "delete"} else 1
        case_number: int | None = None
        total_strikes = 0

        try:
            async with session_factory.begin() as session:
                await ensure_guild(
                    session,
                    guild_id=guild.id,
                    name=guild.name,
                    icon_hash=guild.icon.key if guild.icon is not None else None,
                )
                max_stmt = select(func.coalesce(func.max(ModerationCase.case_number), 0)).where(
                    ModerationCase.guild_id == guild.id
                )
                current_max = int((await session.execute(max_stmt)).scalar_one())
                case_number = current_max + 1
                session.add(
                    ModerationCase(
                        guild_id=guild.id,
                        case_number=case_number,
                        target_user_id=member.id,
                        moderator_id=self.bot.user.id if self.bot.user else None,
                        action="automod",
                        reason=f"AutoMod triggered ({violation})",
                        strikes=strikes_to_add,
                        active=True,
                        expires_at=expires_at if strikes_to_add > 0 else None,
                        details={"violation": violation, "rule_action": rule_action},
                    )
                )
                await session.flush()

                strikes_stmt = select(func.coalesce(func.sum(ModerationCase.strikes), 0)).where(
                    ModerationCase.guild_id == guild.id,
                    ModerationCase.target_user_id == member.id,
                    ModerationCase.active.is_(True),
                    (ModerationCase.expires_at.is_(None)) | (ModerationCase.expires_at > now_utc),
                )
                total_strikes = int((await session.execute(strikes_stmt)).scalar_one())
        except SQLAlchemyError as exc:
            logger.error("Failed to persist moderation case for guild %s: %s", guild.id, exc)
            return None, None

        escalation_rules = getattr(settings, "escalation_rules", [])
        rule = self._select_escalation_rule(total_strikes, escalation_rules)
        if rule is None:
            return case_number, None

        escalated: str | None = None
        reason_str = f"AutoMod escalation at {total_strikes} strikes (Case #{case_number})"
        try:
            if rule.action == "timeout" and rule.duration_minutes > 0:
                await member.timeout(timedelta(minutes=rule.duration_minutes), reason=reason_str)
                escalated = f"timeout:{rule.duration_minutes}m"
            elif rule.action == "quarantine":
                if await self._apply_quarantine(guild=guild, member=member, reason=reason_str):
                    escalated = "quarantine"
            elif rule.action == "kick":
                await member.kick(reason=reason_str)
                escalated = "kick"
            elif rule.action == "ban":
                await member.ban(reason=reason_str, delete_message_seconds=0)
                escalated = "ban"
        except (discord.Forbidden, discord.HTTPException) as exc:
            logger.warning("Failed strike escalation %s on %s: %s", rule.action, member.id, exc)

        return case_number, escalated

    async def _enforce_message(self, message: discord.Message) -> None:
        """Evaluate and enforce auto-moderation rules on a guild message."""
        if message.author.bot or message.guild is None:
            return
        if not isinstance(message.author, discord.Member):
            return

        settings = await self.get_moderation_settings(message.guild.id)
        if not settings.enabled:
            return
        if message.channel.id in set(getattr(settings, "exempt_channel_ids", [])):
            return
        if self._is_exempt(message.author, settings):
            return

        mention_count = len(message.mentions) + len(message.role_mentions)
        raw_attachments = getattr(message, "attachments", ())
        attachment_names = (
            [att.filename for att in raw_attachments if hasattr(att, "filename")]
            if isinstance(raw_attachments, list | tuple)
            else []
        )
        violation = self.detect_violation(
            message.content,
            mention_count,
            settings,
            attachment_names=attachment_names,
        )
        if violation is None:
            violation = self._detect_spam_flood(
                message.guild.id,
                message.author.id,
                settings,
                content=message.content,
            )
        if violation is None:
            return

        rule_action = self._pick_rule_action(violation, settings)
        should_delete = settings.auto_delete_violations and rule_action != "log"
        deleted = False
        if should_delete:
            try:
                await message.delete()
                deleted = True
            except (discord.Forbidden, discord.HTTPException, discord.NotFound) as exc:
                logger.warning(
                    "Could not delete violating message %s in guild %s: %s",
                    message.id,
                    message.guild.id,
                    exc,
                )

        timed_out_minutes = 0
        target_timeout = (
            settings.auto_timeout_minutes
            if settings.auto_timeout_minutes > 0
            else (10 if rule_action == "timeout" else 0)
        )
        if target_timeout > 0:
            try:
                await message.author.timeout(
                    timedelta(minutes=target_timeout),
                    reason=f"VisionBOT Auto-Moderation: {violation}",
                )
                timed_out_minutes = target_timeout
            except (discord.Forbidden, discord.HTTPException) as exc:
                logger.warning(
                    "Could not auto-timeout member %s in guild %s: %s",
                    message.author.id,
                    message.guild.id,
                    exc,
                )

        if rule_action == "quarantine":
            await self._apply_quarantine(
                guild=message.guild,
                member=message.author,
                reason=f"VisionBOT AutoMod: {violation}",
            )
        elif rule_action == "kick":
            with contextlib.suppress(discord.Forbidden, discord.HTTPException):
                await message.author.kick(reason=f"VisionBOT AutoMod: {violation}")
        elif rule_action == "ban":
            with contextlib.suppress(discord.Forbidden, discord.HTTPException):
                await message.author.ban(
                    reason=f"VisionBOT AutoMod: {violation}",
                    delete_message_seconds=0,
                )

        case_number, escalated = await self._record_case_and_maybe_escalate(
            guild=message.guild,
            member=message.author,
            violation=violation,
            rule_action=rule_action,
            settings=settings,
        )

        summary = (
            f"Auto-moderation triggered ({violation}) for user {message.author.id} "
            f"in channel {message.channel.id} (deleted={deleted}, timeout={timed_out_minutes}m"
            f"{f', case=#{case_number}' if case_number else ''}"
            f"{f', escalated={escalated}' if escalated else ''})."
        )
        await self._record_audit(
            guild=message.guild,
            actor_id=message.author.id,
            action="moderation_automod",
            status="enforced" if (deleted or timed_out_minutes > 0 or escalated) else "flagged",
            summary=summary,
            details={
                "violation": violation,
                "rule_action": rule_action,
                "channel_id": message.channel.id,
                "message_id": message.id,
                "deleted": deleted,
                "timed_out_minutes": timed_out_minutes,
                "case_number": case_number,
                "escalated": escalated,
            },
        )

        if settings.log_channel_id is not None:
            log_channel = message.guild.get_channel(settings.log_channel_id)
            if isinstance(log_channel, discord.TextChannel):
                embed = discord.Embed(
                    title="VisionBOT Auto-Moderation",
                    description=summary,
                    color=discord.Color.red(),
                )
                try:
                    await log_channel.send(embed=embed)
                except (discord.Forbidden, discord.HTTPException) as exc:
                    logger.warning(
                        "Failed to send moderation alert to channel %s: %s",
                        settings.log_channel_id,
                        exc,
                    )

    @commands.Cog.listener()
    async def on_message(self, message: discord.Message) -> None:
        """Enforce dynamic auto-moderation rules on incoming guild messages."""
        await self._enforce_message(message)

    @commands.Cog.listener()
    async def on_message_edit(self, before: discord.Message, after: discord.Message) -> None:
        """Re-evaluate auto-moderation when a message is edited to prevent bypasses."""
        if before.content == after.content:
            return
        await self._enforce_message(after)

    @app_commands.command(
        name="mod_status",
        description="Show active VisionBOT dynamic moderation settings for this server.",
    )
    @app_commands.guild_only()
    async def mod_status_command(self, interaction: discord.Interaction) -> None:
        """Display the current dynamic moderation configuration."""
        guild = interaction.guild
        if guild is None or not isinstance(interaction.user, discord.Member):
            await interaction.response.send_message(
                "This command can only be used inside a server.",
                ephemeral=True,
            )
            return

        perms = interaction.user.guild_permissions
        if not (perms.administrator or perms.manage_guild or perms.moderate_members):
            await interaction.response.send_message(
                "Access denied: requires Administrator, Manage Guild, or Moderate Members.",
                ephemeral=True,
            )
            return

        settings = await self.get_moderation_settings(guild.id)
        embed = discord.Embed(
            title="VisionBOT Moderation Settings",
            color=discord.Color.green() if settings.enabled else discord.Color.light_grey(),
        )
        embed.add_field(name="Enabled", value=str(settings.enabled), inline=True)
        embed.add_field(name="Block Invites", value=str(settings.block_invites), inline=True)
        embed.add_field(name="Block Links", value=str(settings.block_links), inline=True)
        embed.add_field(name="Max Mentions", value=str(settings.max_mentions), inline=True)
        embed.add_field(
            name="Auto-Timeout",
            value=f"{settings.auto_timeout_minutes}m" if settings.auto_timeout_minutes else "Off",
            inline=True,
        )
        embed.add_field(
            name="Blocked Words",
            value=str(len(settings.blocked_words)),
            inline=True,
        )
        embed.add_field(
            name="Log Channel",
            value=f"<#{settings.log_channel_id}>" if settings.log_channel_id else "Not set",
            inline=True,
        )
        await interaction.response.send_message(embed=embed, ephemeral=True)

    @app_commands.command(
        name="mod_timeout",
        description="Apply a moderation timeout to a member when moderation module is enabled.",
    )
    @app_commands.describe(
        member="Target member to timeout.",
        minutes="Timeout duration in minutes (1 to 10080).",
        reason="Audit reason for the timeout.",
    )
    @app_commands.guild_only()
    async def mod_timeout_command(
        self,
        interaction: discord.Interaction,
        member: discord.Member,
        minutes: app_commands.Range[int, 1, 10080],
        reason: str = "VisionBOT moderation action",
    ) -> None:
        """Timeout a member after checking module enablement and Zero-Trust role hierarchy."""
        guild = interaction.guild
        if guild is None or not isinstance(interaction.user, discord.Member):
            await interaction.response.send_message(
                "This command can only be used inside a server.",
                ephemeral=True,
            )
            return

        actor = interaction.user
        if not (actor.guild_permissions.administrator or actor.guild_permissions.moderate_members):
            await interaction.response.send_message(
                "Access denied: requires Moderate Members permission.",
                ephemeral=True,
            )
            return

        settings = await self.get_moderation_settings(guild.id)
        if not settings.enabled:
            await interaction.response.send_message(
                "The moderation module is currently disabled in server settings.",
                ephemeral=True,
            )
            return

        if member.id == actor.id or member.id == guild.owner_id:
            await interaction.response.send_message(
                "Cannot timeout yourself or the server owner.",
                ephemeral=True,
            )
            return

        if actor.id != guild.owner_id and actor.top_role <= member.top_role:
            await interaction.response.send_message(
                "Zero-Trust hierarchy denial: your top role must outrank the target member.",
                ephemeral=True,
            )
            return

        if guild.me is None or guild.me.top_role <= member.top_role:
            await interaction.response.send_message(
                "Bot hierarchy denial: bot top role must outrank the target member.",
                ephemeral=True,
            )
            return

        try:
            await member.timeout(timedelta(minutes=minutes), reason=reason)
        except (discord.Forbidden, discord.HTTPException) as exc:
            logger.error("Failed to timeout member %s in guild %s: %s", member.id, guild.id, exc)
            await interaction.response.send_message(
                f"Failed to apply timeout: `{exc}`",
                ephemeral=True,
            )
            return

        summary = f"Timed out member {member.id} for {minutes}m by {actor.id}: {reason}"
        await self._record_audit(
            guild=guild,
            actor_id=actor.id,
            action="moderation_timeout",
            status="success",
            summary=summary,
            details={"target_id": member.id, "minutes": minutes, "reason": reason},
        )
        await interaction.response.send_message(
            f"Applied **{minutes} minute** timeout to {member.mention}.",
            ephemeral=True,
        )


async def setup(bot: VisionBotClient) -> None:
    """Register ModerationCog on the bot."""
    await bot.add_cog(ModerationCog(bot))
