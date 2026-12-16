"""Slash commands for exporting and applying declarative Discord guild snapshots."""

from __future__ import annotations

import io
import logging
from typing import TYPE_CHECKING

import discord
from discord import app_commands
from discord.ext import commands
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.bot.core.snapshot import capture_guild_snapshot
from app.db.models import AuditLog, GuildSnapshot
from app.db.repository import ensure_guild
from app.schemas.structure import GuildTreeSchema

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.structure")

MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024  # 2 MiB


def _has_guild_admin_access(member: discord.Member) -> bool:
    """Zero-Trust check verifying Administrator or Manage Guild permissions."""
    perms = member.guild_permissions
    return perms.administrator or perms.manage_guild


class StructureCog(commands.Cog):
    """Provides /snapshot and /apply_snapshot for local Infrastructure-as-Code operations."""

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot

    @app_commands.command(
        name="snapshot",
        description="Export the current server structure as a validated VisionBOT JSON snapshot.",
    )
    @app_commands.guild_only()
    async def snapshot_command(self, interaction: discord.Interaction) -> None:
        """Capture the current guild structure and return it as a JSON file attachment."""
        guild = interaction.guild
        if guild is None or not isinstance(interaction.user, discord.Member):
            await interaction.response.send_message(
                "This command can only be executed inside a Discord server.",
                ephemeral=True,
            )
            return

        if not _has_guild_admin_access(interaction.user):
            await interaction.response.send_message(
                "Access denied: requires Administrator or Manage Guild permission.",
                ephemeral=True,
            )
            return

        await interaction.response.defer(ephemeral=True, thinking=True)

        tree = capture_guild_snapshot(guild)
        if self.bot.session_factory is not None:
            try:
                async with self.bot.session_factory.begin() as session:
                    await ensure_guild(
                        session,
                        guild_id=guild.id,
                        name=guild.name,
                        icon_hash=guild.icon.key if guild.icon is not None else None,
                    )
                    session.add(
                        GuildSnapshot(
                            guild_id=guild.id,
                            kind="manual",
                            created_by=interaction.user.id,
                            tree=tree.model_dump(mode="json"),
                        )
                    )
            except SQLAlchemyError:
                logger.exception("Could not persist snapshot for guild %s", guild.id)
                await interaction.followup.send(
                    "Could not save the snapshot. Please try again.",
                    ephemeral=True,
                )
                return
        payload_bytes = tree.model_dump_json(indent=2).encode("utf-8")
        attachment = discord.File(
            fp=io.BytesIO(payload_bytes),
            filename=f"visionbot_snapshot_{guild.id}.json",
        )

        embed = discord.Embed(
            title="VisionBOT Snapshot Captured",
            description=f"Declarative structure exported for **{guild.name}** (`{guild.id}`).",
            color=discord.Color.blurple(),
        )
        embed.add_field(name="Roles", value=str(len(tree.roles)), inline=True)
        embed.add_field(name="Categories", value=str(len(tree.categories)), inline=True)
        embed.add_field(name="Channels", value=str(len(tree.channels)), inline=True)

        await interaction.followup.send(embed=embed, file=attachment, ephemeral=True)

    @app_commands.command(
        name="apply_snapshot",
        description="Reconcile this server against an uploaded VisionBOT JSON snapshot.",
    )
    @app_commands.describe(
        snapshot_file="Validated VisionBOT GuildTreeSchema JSON file.",
    )
    @app_commands.guild_only()
    async def apply_snapshot_command(
        self,
        interaction: discord.Interaction,
        snapshot_file: discord.Attachment,
    ) -> None:
        """Validate an uploaded GuildTreeSchema JSON and execute the 6-phase DAG reconciler."""
        guild = interaction.guild
        if guild is None or not isinstance(interaction.user, discord.Member):
            await interaction.response.send_message(
                "This command can only be executed inside a Discord server.",
                ephemeral=True,
            )
            return

        if not _has_guild_admin_access(interaction.user):
            await interaction.response.send_message(
                "Access denied: requires Administrator or Manage Guild permission.",
                ephemeral=True,
            )
            return

        if snapshot_file.size > MAX_SNAPSHOT_BYTES:
            await interaction.response.send_message(
                f"Snapshot file exceeds maximum allowed size ({MAX_SNAPSHOT_BYTES // 1024} KiB).",
                ephemeral=True,
            )
            return

        await interaction.response.defer(ephemeral=True, thinking=True)

        try:
            raw_bytes = await snapshot_file.read()
            plan = GuildTreeSchema.model_validate_json(raw_bytes)
        except discord.HTTPException as exc:
            logger.error("Failed to download snapshot attachment: %s", exc)
            await interaction.followup.send(
                "Failed to read the uploaded attachment from Discord.",
                ephemeral=True,
            )
            return
        except ValidationError as exc:
            error_preview = "; ".join(
                f"{'.'.join(str(part) for part in err['loc'])}: {err['msg']}"
                for err in exc.errors()[:5]
            )
            await interaction.followup.send(
                f"Invalid VisionBOT snapshot schema:\n```{error_preview}```",
                ephemeral=True,
            )
            return

        if plan.guild_id != guild.id:
            await interaction.followup.send(
                f"Snapshot guild_id (`{plan.guild_id}`) does not match this server (`{guild.id}`).",
                ephemeral=True,
            )
            return

        try:
            actor = await guild.fetch_member(interaction.user.id)
        except discord.HTTPException as exc:
            logger.warning("Failed to verify member before reconciliation: %s", exc)
            await interaction.followup.send(
                "Unable to verify your current server permissions.",
                ephemeral=True,
            )
            return
        if not _has_guild_admin_access(actor):
            await interaction.followup.send(
                "Access denied: requires Administrator or Manage Guild permission.",
                ephemeral=True,
            )
            return

        session_factory = getattr(self.bot, "session_factory", None)
        icon_hash = guild.icon.key if getattr(guild, "icon", None) is not None else None
        if session_factory is not None:
            pre_tree = capture_guild_snapshot(guild)
            try:
                async with session_factory.begin() as session:
                    await ensure_guild(
                        session,
                        guild_id=guild.id,
                        name=guild.name,
                        icon_hash=icon_hash,
                    )
                    session.add(
                        GuildSnapshot(
                            guild_id=guild.id,
                            kind="pre_deploy",
                            label="Pre-apply_snapshot backup",
                            created_by=actor.id,
                            tree=pre_tree.model_dump(mode="json"),
                        )
                    )
            except SQLAlchemyError:
                logger.exception(
                    "Failed to save pre_deploy snapshot before /apply_snapshot for guild %s",
                    guild.id,
                )
                await interaction.followup.send(
                    "Could not save pre_deploy backup before applying snapshot. Aborted.",
                    ephemeral=True,
                )
                return

        result = await self.bot.reconciler.reconcile(
            guild=guild,
            plan=plan,
            actor=actor,
        )

        if session_factory is not None:
            try:
                async with session_factory.begin() as session:
                    await ensure_guild(
                        session,
                        guild_id=guild.id,
                        name=guild.name,
                        icon_hash=icon_hash,
                    )
                    roles_summary = (
                        f"+{result.roles_created}/~{result.roles_updated}/-{result.roles_deleted}"
                    )
                    cats_summary = (
                        f"+{result.categories_created}/~{result.categories_updated}"
                        f"/-{result.categories_deleted}"
                    )
                    chans_summary = (
                        f"+{result.channels_created}/~{result.channels_updated}"
                        f"/-{result.channels_deleted}"
                    )
                    session.add(
                        AuditLog(
                            guild_id=guild.id,
                            actor_id=actor.id,
                            job_id=result.job_id,
                            action="bot_command",
                            status="success" if result.success else "partial_failure",
                            summary=(
                                f"/apply_snapshot: roles {roles_summary}, "
                                f"categories {cats_summary}, channels {chans_summary}"
                            ),
                            details=result.model_dump(mode="json"),
                        )
                    )
            except SQLAlchemyError:
                logger.exception(
                    "Failed to persist /apply_snapshot audit log for guild %s",
                    guild.id,
                )

        color = discord.Color.green() if result.success else discord.Color.orange()
        embed = discord.Embed(
            title="VisionBOT Reconciliation Complete"
            if result.success
            else "VisionBOT Reconciliation Completed With Errors",
            description=f"Job `{result.job_id}` finished for **{guild.name}**.",
            color=color,
        )
        embed.add_field(
            name="Roles",
            value=f"+{result.roles_created} / ~{result.roles_updated} / -{result.roles_deleted}",
            inline=True,
        )
        embed.add_field(
            name="Categories",
            value=(
                f"+{result.categories_created} / "
                f"~{result.categories_updated} / "
                f"-{result.categories_deleted}"
            ),
            inline=True,
        )
        embed.add_field(
            name="Channels",
            value=(
                f"+{result.channels_created} / "
                f"~{result.channels_updated} / "
                f"-{result.channels_deleted}"
            ),
            inline=True,
        )

        if result.warnings:
            warnings_text = "\n".join(f"- {w}" for w in result.warnings[:5])
            embed.add_field(
                name=f"Warnings ({len(result.warnings)})",
                value=warnings_text[:1024],
                inline=False,
            )

        if result.errors:
            errors_text = "\n".join(f"- {e}" for e in result.errors[:5])
            embed.add_field(
                name=f"Errors ({len(result.errors)})",
                value=errors_text[:1024],
                inline=False,
            )

        await interaction.followup.send(embed=embed, ephemeral=True)


async def setup(bot: VisionBotClient) -> None:
    """Register StructureCog on the bot."""
    await bot.add_cog(StructureCog(bot))
