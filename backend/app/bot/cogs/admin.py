"""Administrative cogs for hot-reloading extensions and inspecting bot diagnostics."""

from __future__ import annotations

import logging
import platform
import re
from typing import TYPE_CHECKING

import discord
from discord import app_commands
from discord.ext import commands

if TYPE_CHECKING:
    from app.bot.client import VisionBotClient

logger = logging.getLogger("visionbot.cogs.admin")

_SAFE_COG_NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
_COG_MODULE_PREFIX = "app.bot.cogs."


class AdminCog(commands.Cog):
    """Provides /cog hot-reload operations and /diagnostics for bot owners."""

    extension_group = app_commands.Group(
        name="cog",
        description="Hot-reload and inspect VisionBOT cog extensions (owner only).",
    )

    def __init__(self, bot: VisionBotClient) -> None:
        self.bot = bot

    async def _is_authorized_owner(self, user: discord.abc.User) -> bool:
        """Check whether the user is an authorized VisionBOT owner."""
        if self.bot.owner_ids and user.id in self.bot.owner_ids:
            return True
        return await self.bot.is_owner(user)

    @extension_group.command(name="reload", description="Hot-reload a VisionBOT cog by short name.")
    @app_commands.describe(name="Short cog name (e.g., structure, admin, moderation, logs).")
    async def reload_cog(self, interaction: discord.Interaction, name: str) -> None:
        """Reload an allowlisted cog under app.bot.cogs.* without restarting the bot."""
        if not await self._is_authorized_owner(interaction.user):
            await interaction.response.send_message(
                "Access denied: this command is restricted to VisionBOT owners.",
                ephemeral=True,
            )
            return

        normalized = name.strip().lower()
        if not _SAFE_COG_NAME_RE.match(normalized):
            await interaction.response.send_message(
                "Invalid cog name. Use lowercase alphanumeric characters and underscores only.",
                ephemeral=True,
            )
            return

        extension_path = f"{_COG_MODULE_PREFIX}{normalized}"
        await interaction.response.defer(ephemeral=True, thinking=True)

        try:
            if extension_path in self.bot.extensions:
                await self.bot.reload_extension(extension_path)
                action = "Reloaded"
            else:
                await self.bot.load_extension(extension_path)
                action = "Loaded"
            logger.info("%s extension %s by owner %s", action, extension_path, interaction.user.id)
            await interaction.followup.send(
                f"{action} extension `{extension_path}` successfully.",
                ephemeral=True,
            )
        except commands.ExtensionError as exc:
            logger.error("Failed to reload extension %s: %s", extension_path, exc)
            await interaction.followup.send(
                f"Failed to reload `{extension_path}`: `{exc}`",
                ephemeral=True,
            )

    @extension_group.command(name="list", description="List currently loaded VisionBOT extensions.")
    async def list_cogs(self, interaction: discord.Interaction) -> None:
        """Display all loaded bot extensions."""
        if not await self._is_authorized_owner(interaction.user):
            await interaction.response.send_message(
                "Access denied: this command is restricted to VisionBOT owners.",
                ephemeral=True,
            )
            return

        loaded = sorted(self.bot.extensions.keys())
        formatted = "\n".join(f"- `{ext}`" for ext in loaded) if loaded else "_None_"
        await interaction.response.send_message(
            f"**Loaded Extensions ({len(loaded)}):**\n{formatted}",
            ephemeral=True,
        )

    @app_commands.command(
        name="diagnostics",
        description="Display VisionBOT runtime health, sharding, and latency diagnostics.",
    )
    async def diagnostics(self, interaction: discord.Interaction) -> None:
        """Show runtime diagnostics for VisionBOT."""
        if not await self._is_authorized_owner(interaction.user):
            await interaction.response.send_message(
                "Access denied: this command is restricted to VisionBOT owners.",
                ephemeral=True,
            )
            return

        latency_ms = round(self.bot.latency * 1000, 1)
        embed = discord.Embed(
            title="VisionBOT Diagnostics",
            color=discord.Color.teal(),
        )
        embed.add_field(name="Latency", value=f"{latency_ms} ms", inline=True)
        embed.add_field(name="Shards", value=str(self.bot.shard_count or 1), inline=True)
        embed.add_field(name="Guilds", value=str(len(self.bot.guilds)), inline=True)
        embed.add_field(name="Loaded Cogs", value=str(len(self.bot.extensions)), inline=True)
        embed.add_field(name="Python", value=platform.python_version(), inline=True)
        embed.add_field(name="discord.py", value=discord.__version__, inline=True)

        await interaction.response.send_message(embed=embed, ephemeral=True)


async def setup(bot: VisionBotClient) -> None:
    """Register AdminCog on the bot."""
    await bot.add_cog(AdminCog(bot))
