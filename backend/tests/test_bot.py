from unittest.mock import AsyncMock, Mock

import discord
import pytest
from discord.ext import commands

from app.bot.client import VisionBotClient
from app.bot.cogs.structure import StructureCog
from app.bot.core.reconciler import GuildReconciler
from app.schemas.structure import GuildTreeSchema


async def test_startup_loads_and_syncs_slash_commands(monkeypatch: pytest.MonkeyPatch) -> None:
    bot = VisionBotClient()
    sync = AsyncMock(return_value=[])
    monkeypatch.setattr(bot.tree, "sync", sync)

    async with bot:
        await bot.setup_hook()

        assert isinstance(bot, commands.AutoShardedBot)
        assert {command.name for command in bot.tree.get_commands()} == {
            "snapshot",
            "apply_snapshot",
            "diagnostics",
            "cog",
            "mod_status",
            "mod_timeout",
        }
        sync.assert_awaited_once()


async def test_apply_snapshot_rechecks_member_after_reading_attachment() -> None:
    actor = Mock(
        spec=discord.Member, id=800, guild_permissions=discord.Permissions(manage_guild=True)
    )
    revoked = Mock(spec=discord.Member, guild_permissions=discord.Permissions.none())
    guild = Mock(spec=discord.Guild, id=100)
    guild.fetch_member.return_value = revoked
    interaction = Mock(spec=discord.Interaction, guild=guild, user=actor)
    interaction.response = Mock(spec=discord.InteractionResponse)
    interaction.followup = Mock(spec=discord.Webhook)
    snapshot = GuildTreeSchema(guild_id=100, guild_name="Server").model_dump_json().encode()
    attachment = Mock(spec=discord.Attachment, size=len(snapshot))
    attachment.read.return_value = snapshot
    bot = Mock(spec=VisionBotClient)
    bot.reconciler = Mock(reconcile=AsyncMock())
    cog = StructureCog(bot)

    await cog.apply_snapshot_command.callback(cog, interaction, attachment)

    guild.fetch_member.assert_awaited_once_with(800)
    bot.reconciler.reconcile.assert_not_awaited()
    assert "Access denied" in interaction.followup.send.await_args.args[0]


async def test_snapshot_attachment_can_be_applied_without_changes() -> None:
    actor = Mock(
        spec=discord.Member, id=800, guild_permissions=discord.Permissions(manage_guild=True)
    )
    guild = Mock(spec=discord.Guild, id=100)
    guild.name = "Server"
    guild.roles = []
    guild.categories = []
    guild.channels = []
    guild.fetch_member.return_value = actor
    interaction = Mock(spec=discord.Interaction, guild=guild, user=actor)
    interaction.response = Mock(spec=discord.InteractionResponse)
    interaction.followup = Mock(spec=discord.Webhook)
    bot = Mock(spec=VisionBotClient)
    bot.reconciler = GuildReconciler()
    bot.session_factory = None
    cog = StructureCog(bot)

    await cog.snapshot_command.callback(cog, interaction)

    exported = interaction.followup.send.await_args.kwargs["file"]
    snapshot = exported.fp.read()
    exported.close()
    assert GuildTreeSchema.model_validate_json(snapshot).guild_id == guild.id
    attachment = Mock(spec=discord.Attachment, size=len(snapshot))
    attachment.read.return_value = snapshot

    await cog.apply_snapshot_command.callback(cog, interaction, attachment)

    embed = interaction.followup.send.await_args.kwargs["embed"]
    assert embed.title == "VisionBOT Reconciliation Complete"
    assert all(field.value == "+0 / ~0 / -0" for field in embed.fields)
