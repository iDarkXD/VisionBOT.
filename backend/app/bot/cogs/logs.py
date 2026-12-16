"""Dynamic Discord audit logging cog governed by guilds.settings['logs'] in PostgreSQL."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

import discord
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.settings_cache import get_cached_guild_settings, set_cached_guild_settings
from app.db.models import AuditLog, Guild
from app.db.repository import ensure_guild
from app.schemas.jobs import LogsSettingsSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.logs")


_LOG_CHANNEL_ATTRS: dict[str, str] = {
    "messages": "message_log_channel_id",
    "members": "member_log_channel_id",
    "server": "server_log_channel_id",
    "voice": "voice_log_channel_id",
}


class LogsCog(commands.Cog):
    """Dynamic guild audit logger streaming Discord events to log channels and PostgreSQL."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot

    @staticmethod
    def _resolve_log_channel_id(settings: LogsSettingsSchema, category: str) -> int | None:
        attr = _LOG_CHANNEL_ATTRS.get(category)
        if attr:
            specific = getattr(settings, attr, None)
            if isinstance(specific, int):
                return specific
        return settings.log_channel_id

    @staticmethod
    def _is_log_channel(settings: LogsSettingsSchema, channel_id: int) -> bool:
        configured = {
            getattr(settings, "log_channel_id", None),
            getattr(settings, "message_log_channel_id", None),
            getattr(settings, "member_log_channel_id", None),
            getattr(settings, "server_log_channel_id", None),
            getattr(settings, "voice_log_channel_id", None),
        }
        return channel_id in {cid for cid in configured if cid is not None}

    async def get_logs_settings(self, guild_id: int) -> LogsSettingsSchema:
        """Load and validate guilds.settings['logs'] with short-TTL Redis caching."""
        redis = getattr(self.bot, "redis", None)
        cached = await get_cached_guild_settings(redis, guild_id)
        if cached is not None:
            raw_logs = cached.get("logs")
            if isinstance(raw_logs, dict):
                try:
                    return LogsSettingsSchema.model_validate(raw_logs)
                except ValidationError:
                    pass
            return LogsSettingsSchema()

        session_factory = getattr(self.bot, "session_factory", None)
        if session_factory is None:
            return LogsSettingsSchema()

        try:
            async with session_factory() as session:
                db_guild = await session.get(Guild, guild_id)
                if db_guild is None or not isinstance(db_guild.settings, dict):
                    await set_cached_guild_settings(redis, guild_id, {})
                    return LogsSettingsSchema()
                await set_cached_guild_settings(redis, guild_id, db_guild.settings)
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
        category: str = "general",
        actor_id: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Send an audit embed to the configured Discord log channel and persist in PostgreSQL."""
        channel_id = self._resolve_log_channel_id(settings, category)
        if channel_id is not None:
            target = guild.get_channel(channel_id)
            if isinstance(target, discord.TextChannel):
                embed = discord.Embed(title=title, description=summary, color=color)
                try:
                    await target.send(embed=embed)
                except (discord.Forbidden, discord.HTTPException) as exc:
                    logger.warning(
                        "Failed to send audit embed to channel %s in guild %s: %s",
                        channel_id,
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
    async def on_message(self, message: discord.Message) -> None:
        """Optionally log sent guild messages when track_message_sends is enabled."""
        if message.guild is None or message.author.bot:
            return
        settings = await self.get_logs_settings(message.guild.id)
        if not (settings.enabled and settings.track_messages and settings.track_message_sends):
            return
        if self._is_log_channel(settings, message.channel.id):
            return

        preview = (message.content or "<empty/attachment>")[:300]
        await self._dispatch_log(
            guild=message.guild,
            settings=settings,
            category="messages",
            action="log_message_send",
            title="Message Sent",
            summary=f"Author `{message.author.id}` in <#{message.channel.id}>:\n{preview}",
            color=discord.Color.blue(),
            actor_id=message.author.id,
            details={"channel_id": message.channel.id, "message_id": message.id},
        )

    @commands.Cog.listener()
    async def on_message_delete(self, message: discord.Message) -> None:
        """Log deleted guild messages when logs.track_messages is enabled."""
        if message.guild is None or message.author.bot:
            return
        settings = await self.get_logs_settings(message.guild.id)
        if not (settings.enabled and settings.track_messages):
            return
        if self._is_log_channel(settings, message.channel.id):
            return

        preview = (message.content or "<empty/attachment>")[:300]
        await self._dispatch_log(
            guild=message.guild,
            settings=settings,
            category="messages",
            action="log_message_delete",
            title="Message Deleted",
            summary=f"Author `{message.author.id}` in <#{message.channel.id}>:\n{preview}",
            color=discord.Color.orange(),
            actor_id=message.author.id,
            details={"channel_id": message.channel.id, "message_id": message.id},
        )

    @commands.Cog.listener()
    async def on_bulk_message_delete(self, messages: list[discord.Message]) -> None:
        """Log bulk deleted guild messages when track_message_bulk_delete is enabled."""
        if not messages:
            return
        first = messages[0]
        if first.guild is None:
            return
        settings = await self.get_logs_settings(first.guild.id)
        if not (
            settings.enabled and settings.track_messages and settings.track_message_bulk_delete
        ):
            return
        if self._is_log_channel(settings, first.channel.id):
            return

        await self._dispatch_log(
            guild=first.guild,
            settings=settings,
            category="messages",
            action="log_message_bulk_delete",
            title="Bulk Messages Deleted",
            summary=f"{len(messages)} messages purged in <#{first.channel.id}>.",
            color=discord.Color.dark_orange(),
            details={"channel_id": first.channel.id, "count": len(messages)},
        )

    @commands.Cog.listener()
    async def on_message_edit(self, before: discord.Message, after: discord.Message) -> None:
        """Log edited guild messages when content changes and logs.track_messages is enabled."""
        if after.guild is None or after.author.bot or before.content == after.content:
            return
        settings = await self.get_logs_settings(after.guild.id)
        if not (settings.enabled and settings.track_messages):
            return
        if self._is_log_channel(settings, after.channel.id):
            return

        before_preview = (before.content or "<empty>")[:150]
        after_preview = (after.content or "<empty>")[:150]
        await self._dispatch_log(
            guild=after.guild,
            settings=settings,
            category="messages",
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
            category="members",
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
            category="members",
            action="log_member_remove",
            title="Member Left",
            summary=f"`{member}` (`{member.id}`) left the server.",
            color=discord.Color.red(),
            actor_id=member.id,
            details={"member_id": member.id},
        )

    @commands.Cog.listener()
    async def on_member_update(self, before: discord.Member, after: discord.Member) -> None:
        """Log nickname, role, and timeout changes when track_member_updates is enabled."""
        settings = await self.get_logs_settings(after.guild.id)
        if not (settings.enabled and settings.track_members and settings.track_member_updates):
            return

        changes: list[str] = []
        if before.nick != after.nick:
            changes.append(f"Nickname: `{before.nick}` -> `{after.nick}`")
        before_roles = {role.id for role in before.roles}
        after_roles = {role.id for role in after.roles}
        if before_roles != after_roles:
            added = len(after_roles - before_roles)
            removed = len(before_roles - after_roles)
            changes.append(f"Roles changed (+{added} / -{removed})")
        if before.timed_out_until != after.timed_out_until:
            changes.append(f"Timeout updated -> `{after.timed_out_until}`")
        if not changes:
            return

        await self._dispatch_log(
            guild=after.guild,
            settings=settings,
            category="members",
            action="log_member_update",
            title="Member Updated",
            summary=f"{after.mention} (`{after.id}`): {'; '.join(changes)}",
            color=discord.Color.teal(),
            actor_id=after.id,
            details={"member_id": after.id, "changes": changes},
        )

    @commands.Cog.listener()
    async def on_member_ban(
        self, guild: discord.Guild, user: discord.User | discord.Member
    ) -> None:
        """Log member bans when track_bans is enabled."""
        settings = await self.get_logs_settings(guild.id)
        if not (settings.enabled and settings.track_bans):
            return
        await self._dispatch_log(
            guild=guild,
            settings=settings,
            category="members",
            action="log_member_ban",
            title="Member Banned",
            summary=f"User `{user}` (`{user.id}`) was banned from the server.",
            color=discord.Color.dark_red(),
            actor_id=user.id,
            details={"user_id": user.id},
        )

    @commands.Cog.listener()
    async def on_member_unban(self, guild: discord.Guild, user: discord.User) -> None:
        """Log member unbans when track_bans is enabled."""
        settings = await self.get_logs_settings(guild.id)
        if not (settings.enabled and settings.track_bans):
            return
        await self._dispatch_log(
            guild=guild,
            settings=settings,
            category="members",
            action="log_member_unban",
            title="Member Unbanned",
            summary=f"User `{user}` (`{user.id}`) was unbanned.",
            color=discord.Color.green(),
            actor_id=user.id,
            details={"user_id": user.id},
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
            category="server",
            action="log_channel_create",
            title="Channel Created",
            summary=f"Channel **{channel.name}** (`{channel.id}`, type=`{channel.type}`).",
            color=discord.Color.blurple(),
            details={"channel_id": channel.id, "channel_name": channel.name},
        )

    @commands.Cog.listener()
    async def on_guild_channel_update(
        self, before: discord.abc.GuildChannel, after: discord.abc.GuildChannel
    ) -> None:
        """Log channel modifications when logs.track_channels is enabled."""
        settings = await self.get_logs_settings(after.guild.id)
        if not (settings.enabled and settings.track_channels):
            return
        changes: list[str] = []
        if before.name != after.name:
            changes.append(f"Name `{before.name}` -> `{after.name}`")
        if getattr(before, "category_id", None) != getattr(after, "category_id", None):
            changes.append("Category moved")
        if getattr(before, "overwrites", None) != getattr(after, "overwrites", None):
            changes.append("Overwrites modified")
        if not changes:
            return
        await self._dispatch_log(
            guild=after.guild,
            settings=settings,
            category="server",
            action="log_channel_update",
            title="Channel Updated",
            summary=f"Channel **{after.name}** (`{after.id}`): {'; '.join(changes)}.",
            color=discord.Color.blue(),
            details={"channel_id": after.id, "changes": changes},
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
            category="server",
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
            category="server",
            action="log_role_create",
            title="Role Created",
            summary=f"Role **{role.name}** (`{role.id}`).",
            color=discord.Color.blurple(),
            details={"role_id": role.id, "role_name": role.name},
        )

    @commands.Cog.listener()
    async def on_guild_role_update(self, before: discord.Role, after: discord.Role) -> None:
        """Log role updates when logs.track_roles is enabled."""
        settings = await self.get_logs_settings(after.guild.id)
        if not (settings.enabled and settings.track_roles):
            return
        changes: list[str] = []
        if before.name != after.name:
            changes.append(f"Name `{before.name}` -> `{after.name}`")
        if before.color.value != after.color.value:
            changes.append("Color updated")
        if before.permissions.value != after.permissions.value:
            changes.append("Permissions updated")
        if before.hoist != after.hoist or before.mentionable != after.mentionable:
            changes.append("Display flags updated")
        if not changes:
            return
        await self._dispatch_log(
            guild=after.guild,
            settings=settings,
            category="server",
            action="log_role_update",
            title="Role Updated",
            summary=f"Role **{after.name}** (`{after.id}`): {'; '.join(changes)}.",
            color=discord.Color.blue(),
            details={"role_id": after.id, "changes": changes},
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
            category="server",
            action="log_role_delete",
            title="Role Deleted",
            summary=f"Role **{role.name}** (`{role.id}`).",
            color=discord.Color.dark_red(),
            details={"role_id": role.id, "role_name": role.name},
        )

    @commands.Cog.listener()
    async def on_voice_state_update(
        self,
        member: discord.Member,
        before: discord.VoiceState,
        after: discord.VoiceState,
    ) -> None:
        """Log voice channel joins, moves, and leaves when track_voice is enabled."""
        if member.bot or before.channel == after.channel:
            return
        settings = await self.get_logs_settings(member.guild.id)
        if not (settings.enabled and settings.track_voice):
            return

        if before.channel is None and after.channel is not None:
            desc = f"{member.mention} joined voice **{after.channel.name}**."
        elif before.channel is not None and after.channel is None:
            desc = f"{member.mention} left voice **{before.channel.name}**."
        elif before.channel is not None and after.channel is not None:
            desc = (
                f"{member.mention} moved voice **{before.channel.name}** -> "
                f"**{after.channel.name}**."
            )
        else:
            return

        await self._dispatch_log(
            guild=member.guild,
            settings=settings,
            category="voice",
            action="log_voice_state",
            title="Voice Activity",
            summary=desc,
            color=discord.Color.purple(),
            actor_id=member.id,
            details={
                "member_id": member.id,
                "before_channel_id": before.channel.id if before.channel else None,
                "after_channel_id": after.channel.id if after.channel else None,
            },
        )

    @commands.Cog.listener()
    async def on_interaction(self, interaction: discord.Interaction) -> None:
        """Log slash command and component interactions when track_interactions is enabled."""
        if interaction.guild is None:
            return
        settings = await self.get_logs_settings(interaction.guild.id)
        if not (settings.enabled and settings.track_interactions):
            return

        command_name = getattr(getattr(interaction, "command", None), "qualified_name", None)
        data = interaction.data if isinstance(interaction.data, dict) else {}
        label = command_name or data.get("custom_id") or data.get("name") or str(interaction.type)
        actor_id = interaction.user.id if interaction.user is not None else None
        channel_id = interaction.channel_id
        await self._dispatch_log(
            guild=interaction.guild,
            settings=settings,
            category="server",
            action="log_interaction",
            title="Interaction Executed",
            summary=f"User `{actor_id}` triggered `{label}` in channel `{channel_id}`.",
            color=discord.Color.light_grey(),
            actor_id=actor_id,
            details={
                "interaction_type": str(interaction.type),
                "label": str(label),
                "channel_id": channel_id,
            },
        )


async def setup(bot: VisionBotClient) -> None:
    """Register LogsCog on the bot."""
    await bot.add_cog(LogsCog(bot))
