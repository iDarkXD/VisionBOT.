"""Dynamic Discord audit logging cog governed by guilds.settings['logs'] in PostgreSQL."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

import discord
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.db.models import AuditLog, Guild
from app.db.repository import ensure_guild
from app.schemas.jobs import LogsSettingsSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.logs")


class LogsCog(commands.Cog):
    """Dynamic guild audit logger streaming Discord events to a log channel and PostgreSQL."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot

    async def get_logs_settings(self, guild_id: int) -> LogsSettingsSchema:
        """Load and validate guilds.settings['logs'] from PostgreSQL."""
        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return LogsSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    return LogsSettingsSchema()
                raw_logs = db_guild.settings.get("logs")
                if not isinstance(raw_logs, dict):
                    return LogsSettingsSchema()
                return LogsSettingsSchema.model_validate(raw_logs)
        except (SQLAlchemyError, ValidationError) as exc:
            logger.error(
                "Failed to load logs settings for guild %s: %s",
                guild_id,
                exc,
                extra={"guild_id": guild_id},
            )
            return LogsSettingsSchema()

    async def _dispatch_log(
        self,
        *,
        guild: discord.Guild,
        settings: LogsSettingsSchema,
        action: str,
        title: str,
        summary: str,
        color: discord.Color,
        actor_id: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Send an audit embed to the configured Discord log channel and persist in PostgreSQL."""
        if settings.log_channel_id is not None:
            target = guild.get_channel(settings.log_channel_id)
            if isinstance(target, discord.TextChannel):
                embed = discord.Embed(title=title, description=summary, color=color)
                try:
                    await target.send(embed=embed)
                except (discord.Forbidden, discord.HTTPException) as exc:
                    logger.warning(
                        "Failed to send audit embed to channel %s in guild %s: %s",
                        settings.log_channel_id,
                        guild.id,
                        exc,
                    )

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
                        status="logged",
                        summary=summary,
                        details=details or {},
                    )
                )
        except SQLAlchemyError as exc:
            logger.error(
                "Failed to persist audit event '%s' for guild %s: %s",
                action,
                guild.id,
                exc,
            )

    @commands.Cog.listener()
    async def on_message_delete(self, message: discord.Message) -> None:
        """Log deleted guild messages when logs.track_messages is enabled."""
        if message.guild is None or message.author.bot:
            return
        settings = await self.get_logs_settings(message.guild.id)
        if not (settings.enabled and settings.track_messages):
            return

        preview = (message.content or "<empty/attachment>")[:300]
        await self._dispatch_log(
            guild=message.guild,
            settings=settings,
            action="log_message_delete",
            title="Message Deleted",
            summary=f"Author `{message.author.id}` in <#{message.channel.id}>:\n{preview}",
            color=discord.Color.orange(),
            actor_id=message.author.id,
            details={"channel_id": message.channel.id, "message_id": message.id},
        )

    @commands.Cog.listener()
    async def on_message_edit(self, before: discord.Message, after: discord.Message) -> None:
        """Log edited guild messages when content changes and logs.track_messages is enabled."""
        if after.guild is None or after.author.bot or before.content == after.content:
            return
        settings = await self.get_logs_settings(after.guild.id)
        if not (settings.enabled and settings.track_messages):
            return

        before_preview = (before.content or "<empty>")[:150]
        after_preview = (after.content or "<empty>")[:150]
        await self._dispatch_log(
            guild=after.guild,
            settings=settings,
            action="log_message_edit",
            title="Message Edited",
            summary=(
                f"Author `{after.author.id}` in <#{after.channel.id}>:\n"
                f"**Before:** {before_preview}\n**After:** {after_preview}"
            ),
            color=discord.Color.gold(),
            actor_id=after.author.id,
            details={"channel_id": after.channel.id, "message_id": after.id},
        )

    @commands.Cog.listener()
    async def on_member_join(self, member: discord.Member) -> None:
        """Log member join events when logs.track_members is enabled."""
        settings = await self.get_logs_settings(member.guild.id)
        if not (settings.enabled and settings.track_members):
            return
        await self._dispatch_log(
            guild=member.guild,
            settings=settings,
            action="log_member_join",
            title="Member Joined",
            summary=f"{member.mention} (`{member.id}`) joined the server.",
            color=discord.Color.green(),
            actor_id=member.id,
            details={"member_id": member.id},
        )

    @commands.Cog.listener()
    async def on_member_remove(self, member: discord.Member) -> None:
        """Log member leave/kick events when logs.track_members is enabled."""
        settings = await self.get_logs_settings(member.guild.id)
        if not (settings.enabled and settings.track_members):
            return
        await self._dispatch_log(
            guild=member.guild,
            settings=settings,
            action="log_member_remove",
            title="Member Left",
            summary=f"`{member}` (`{member.id}`) left the server.",
            color=discord.Color.red(),
            actor_id=member.id,
            details={"member_id": member.id},
        )

    @commands.Cog.listener()
    async def on_guild_channel_create(self, channel: discord.abc.GuildChannel) -> None:
        """Log channel creation events when logs.track_channels is enabled."""
        settings = await self.get_logs_settings(channel.guild.id)
        if not (settings.enabled and settings.track_channels):
            return
        await self._dispatch_log(
            guild=channel.guild,
            settings=settings,
            action="log_channel_create",
            title="Channel Created",
            summary=f"Channel **{channel.name}** (`{channel.id}`, type=`{channel.type}`).",
            color=discord.Color.blurple(),
            details={"channel_id": channel.id, "channel_name": channel.name},
        )

    @commands.Cog.listener()
    async def on_guild_channel_delete(self, channel: discord.abc.GuildChannel) -> None:
        """Log channel deletion events when logs.track_channels is enabled."""
        settings = await self.get_logs_settings(channel.guild.id)
        if not (settings.enabled and settings.track_channels):
            return
        await self._dispatch_log(
            guild=channel.guild,
            settings=settings,
            action="log_channel_delete",
            title="Channel Deleted",
            summary=f"Channel **{channel.name}** (`{channel.id}`, type=`{channel.type}`).",
            color=discord.Color.dark_red(),
            details={"channel_id": channel.id, "channel_name": channel.name},
        )

    @commands.Cog.listener()
    async def on_guild_role_create(self, role: discord.Role) -> None:
        """Log role creation events when logs.track_roles is enabled."""
        settings = await self.get_logs_settings(role.guild.id)
        if not (settings.enabled and settings.track_roles):
            return
        await self._dispatch_log(
            guild=role.guild,
            settings=settings,
            action="log_role_create",
            title="Role Created",
            summary=f"Role **{role.name}** (`{role.id}`).",
            color=discord.Color.blurple(),
            details={"role_id": role.id, "role_name": role.name},
        )

    @commands.Cog.listener()
    async def on_guild_role_delete(self, role: discord.Role) -> None:
        """Log role deletion events when logs.track_roles is enabled."""
        settings = await self.get_logs_settings(role.guild.id)
        if not (settings.enabled and settings.track_roles):
            return
        await self._dispatch_log(
            guild=role.guild,
            settings=settings,
            action="log_role_delete",
            title="Role Deleted",
            summary=f"Role **{role.name}** (`{role.id}`).",
            color=discord.Color.dark_red(),
            details={"role_id": role.id, "role_name": role.name},
        )


async def setup(bot: VisionBotClient) -> None:
    """Register LogsCog on the bot."""
    await bot.add_cog(LogsCog(bot))
