"""Dynamic moderation cog governed by guilds.settings['moderation'] in PostgreSQL."""

from __future__ import annotations

import logging
import re
from datetime import timedelta
from typing import TYPE_CHECKING, Any

import discord
from discord import app_commands
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.db.models import AuditLog, Guild
from app.db.repository import ensure_guild
from app.schemas.jobs import ModerationSettingsSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.moderation")

_INVITE_RE = re.compile(
    r"(?:https?://)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com/invite)/[A-Za-z0-9-]+",
    re.IGNORECASE,
)


class ModerationCog(commands.Cog):
    """Dynamic auto-moderation and timeout controls driven by guilds.settings['moderation']."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot

    async def get_moderation_settings(self, guild_id: int) -> ModerationSettingsSchema:
        """Load and validate guilds.settings['moderation'] from PostgreSQL."""
        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return ModerationSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    return ModerationSettingsSchema()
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
    def detect_violation(
        content: str,
        mention_count: int,
        settings: ModerationSettingsSchema,
    ) -> str | None:
        """Evaluate message content against dynamic moderation rules."""
        lowered = content.lower()
        for word in settings.blocked_words:
            cleaned = word.strip().lower()
            if cleaned and cleaned in lowered:
                return f"blocked_word:{cleaned}"

        if settings.block_invites and _INVITE_RE.search(content):
            return "discord_invite"

        if settings.max_mentions > 0 and mention_count > settings.max_mentions:
            return f"mention_spam:{mention_count}>{settings.max_mentions}"

        return None

    @commands.Cog.listener()
    async def on_message(self, message: discord.Message) -> None:
        """Enforce dynamic auto-moderation rules on incoming guild messages."""
        if message.author.bot or message.guild is None:
            return
        if not isinstance(message.author, discord.Member):
            return

        settings = await self.get_moderation_settings(message.guild.id)
        if not settings.enabled:
            return
        if self._is_exempt(message.author, settings):
            return

        mention_count = len(message.mentions) + len(message.role_mentions)
        violation = self.detect_violation(message.content, mention_count, settings)
        if violation is None:
            return

        deleted = False
        if settings.auto_delete_violations:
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

        summary = (
            f"Auto-moderation triggered ({violation}) for user {message.author.id} "
            f"in channel {message.channel.id} (deleted={deleted})."
        )
        await self._record_audit(
            guild=message.guild,
            actor_id=message.author.id,
            action="moderation_automod",
            status="enforced" if deleted else "flagged",
            summary=summary,
            details={
                "violation": violation,
                "channel_id": message.channel.id,
                "message_id": message.id,
                "deleted": deleted,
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
        embed.add_field(name="Max Mentions", value=str(settings.max_mentions), inline=True)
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
