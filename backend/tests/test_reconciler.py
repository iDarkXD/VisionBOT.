from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, Mock, create_autospec

import discord
import pytest

from app.bot.core.reconciler import GuildReconciler
from app.schemas.structure import GuildTreeSchema


def make_guild() -> Mock:
    guild = Mock(spec=discord.Guild, id=100, owner_id=900)
    guild.name = "Server"
    guild._state = SimpleNamespace(http=SimpleNamespace(bulk_channel_update=AsyncMock()))
    guild.get_role.return_value = None
    guild.get_member.return_value = None
    guild.get_channel.return_value = None
    guild.me = SimpleNamespace(top_role=make_role(guild, 101, position=10))
    return guild


def make_role(guild: discord.Guild, role_id: int, *, position: int = 1) -> discord.Role:
    return discord.Role(
        guild=guild,
        state=guild._state,
        data={
            "id": role_id,
            "name": "Team",
            "position": position,
            "permissions": "0",
            "color": 0,
            "hoist": False,
            "managed": False,
            "mentionable": False,
        },
    )


def make_plan(**fields: Any) -> GuildTreeSchema:
    return GuildTreeSchema.model_validate({"guild_id": 100, "guild_name": "Server", **fields})


def named_channel(channel_class: type, channel_id: int, name: str) -> Mock:
    channel = Mock(spec=channel_class, id=channel_id, position=0)
    channel.name = name
    return channel


async def test_six_phases_resolve_references_without_gateway_role_cache() -> None:
    guild = make_guild()
    role = make_role(guild, 300)
    category = named_channel(discord.CategoryChannel, 400, "Internal")
    channel = named_channel(discord.TextChannel, 500, "updates")
    old_channel = named_channel(discord.TextChannel, 501, "old")

    guild.get_channel.side_effect = {400: category, 500: channel, 501: old_channel}.get
    guild.create_role.return_value = role
    guild.create_category.return_value = category
    guild.create_text_channel.return_value = channel
    operations = Mock()
    operations.attach_mock(guild.create_role, "create_role")
    operations.attach_mock(guild.edit_role_positions, "role_positions")
    operations.attach_mock(guild.create_category, "create_category")
    operations.attach_mock(guild.create_text_channel, "create_channel")
    operations.attach_mock(guild._state.http.bulk_channel_update, "channel_positions")
    operations.attach_mock(old_channel.delete, "purge")
    publish = AsyncMock()
    deny_view = discord.Permissions(view_channel=True).value
    overwrite = {"target_type": "role", "target_temp_id": "team", "deny": deny_view}
    plan = make_plan(
        roles=[{"temp_id": "team", "name": "Team", "position": 2}],
        categories=[{"temp_id": "internal", "name": "Internal", "overwrites": [overwrite]}],
        channels=[
            {
                "temp_id": "updates",
                "name": "updates",
                "position": 1,
                "category_temp_id": "internal",
                "overwrites": [overwrite],
            },
            {"id": 501, "name": "old", "delete": True},
        ],
    )

    result = await GuildReconciler(event_publisher=publish).reconcile(guild, plan)

    assert result.success
    assert result.role_id_map == {"team": 300}
    assert result.category_id_map == {"internal": 400}
    assert result.channel_id_map == {"updates": 500}
    assert [call[0] for call in operations.mock_calls] == [
        "create_role",
        "role_positions",
        "create_category",
        "create_channel",
        "channel_positions",
        "purge",
    ]
    assert guild.edit_role_positions.await_args.kwargs["positions"] == {role: 2}
    assert guild.create_category.await_args.kwargs["overwrites"][role].view_channel is False
    channel_kwargs = guild.create_text_channel.await_args.kwargs
    assert channel_kwargs["category"] is category
    assert channel_kwargs["overwrites"][role].view_channel is False
    events = [call.args[0] for call in publish.await_args_list]
    assert [event.phase for event in events if event.message.startswith("Phase ")] == list(
        range(1, 7)
    )
    assert events[-1].level == "success"


async def test_unchanged_snapshot_makes_no_mutation() -> None:
    guild = make_guild()
    role = make_role(guild, 300)
    guild.get_role.side_effect = {300: role}.get
    category = named_channel(discord.CategoryChannel, 400, "Internal")
    channel = named_channel(discord.TextChannel, 500, "updates")
    channel.category_id = 400
    channel.topic = None
    channel.nsfw = False
    channel.slowmode_delay = 0
    category.overwrites = {}
    channel.overwrites = {
        discord.Object(600, type=discord.Member): discord.PermissionOverwrite(view_channel=False)
    }
    guild.get_channel.side_effect = {400: category, 500: channel}.get
    plan = make_plan(
        roles=[{"id": 300, "name": "Team", "position": 1}],
        categories=[{"id": 400, "name": "Internal"}],
        channels=[
            {
                "id": 500,
                "name": "updates",
                "category_id": 400,
                "overwrites": [
                    {
                        "target_type": "member",
                        "target_id": 600,
                        "deny": discord.Permissions(view_channel=True).value,
                    }
                ],
            }
        ],
    )

    result = await GuildReconciler().reconcile(guild, plan)

    assert result.success
    assert (result.roles_updated, result.categories_updated, result.channels_updated) == (0, 0, 0)
    category.edit.assert_not_awaited()
    channel.edit.assert_not_awaited()
    guild.edit_role_positions.assert_not_awaited()
    guild._state.http.bulk_channel_update.assert_not_awaited()


@pytest.mark.parametrize("exception_type", [discord.Forbidden, discord.HTTPException])
async def test_discord_errors_reach_job_result_and_stop_dependent_mutations(
    exception_type: type[discord.HTTPException],
) -> None:
    guild = make_guild()
    old_channel = named_channel(discord.TextChannel, 501, "old")
    guild.get_channel.side_effect = {501: old_channel}.get
    guild.create_role.side_effect = exception_type(
        SimpleNamespace(status=403, reason="Forbidden"), "x" * 1000
    )
    publish = AsyncMock()
    plan = make_plan(
        roles=[{"temp_id": "team", "name": "Team"}],
        channels=[
            {
                "temp_id": "private",
                "name": "private",
                "overwrites": [{"target_type": "role", "target_temp_id": "team", "deny": 1024}],
            },
            {"id": 501, "name": "old", "delete": True},
        ],
    )

    result = await GuildReconciler(event_publisher=publish).reconcile(guild, plan)

    assert not result.success
    assert "Failed to create role" in result.errors[0]
    assert "Cannot resolve role team" in result.errors[1]
    assert any(call.args[0].level == "error" for call in publish.await_args_list)
    guild.create_text_channel.assert_not_awaited()
    old_channel.delete.assert_not_awaited()


async def test_delete_respects_protected_flags_live_roles_and_resource_type(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    guild = make_guild()
    managed = make_role(guild, 300)
    managed.managed = True
    default = make_role(guild, guild.id, position=0)
    protected = named_channel(discord.TextChannel, 500, "protected")
    category = named_channel(discord.CategoryChannel, 400, "Internal")
    guild.get_role.side_effect = {300: managed, 100: default}.get
    guild.get_channel.side_effect = {400: category, 500: protected}.get
    delete_role = AsyncMock()
    monkeypatch.setattr(discord.Role, "delete", delete_role)
    plan = make_plan(
        roles=[
            {"id": 300, "name": "Managed", "delete": True},
            {"id": 100, "name": "Everyone", "delete": True},
        ],
        channels=[
            {"id": 500, "name": "protected", "delete": True, "protected": True},
            {"id": 400, "name": "wrong-type", "delete": True},
        ],
    )

    result = await GuildReconciler().reconcile(guild, plan)

    assert result.roles_deleted == result.channels_deleted == 0
    assert len(result.warnings) == 3
    delete_role.assert_not_awaited()
    protected.delete.assert_not_awaited()
    category.delete.assert_not_awaited()


async def test_stage_creation_uses_discord_py_signature() -> None:
    guild = make_guild()
    stage = named_channel(discord.StageChannel, 500, "meeting")
    guild.create_stage_channel = create_autospec(
        discord.Guild.create_stage_channel.__get__(guild), return_value=stage
    )
    plan = make_plan(
        channels=[{"temp_id": "meeting", "name": "meeting", "type": "stage", "bitrate": 64000}]
    )
    result = await GuildReconciler().reconcile(guild, plan)

    assert result.success
    assert result.channel_id_map == {"meeting": 500}
    assert guild.create_stage_channel.await_args.kwargs["bitrate"] == 64000


async def test_actor_cannot_move_a_role_to_their_own_position() -> None:
    guild = make_guild()
    role = make_role(guild, 300)
    guild.get_role.side_effect = {300: role}.get
    actor = Mock(
        spec=discord.Member,
        id=800,
        top_role=make_role(guild, 301, position=3),
        guild_permissions=discord.Permissions(manage_guild=True),
    )
    plan = make_plan(roles=[{"id": 300, "name": "Team", "position": 3}])

    await GuildReconciler().reconcile(guild, plan, actor=actor)

    guild.edit_role_positions.assert_not_awaited()


async def test_actor_cannot_grant_missing_permissions() -> None:
    guild = make_guild()
    actor = Mock(
        spec=discord.Member,
        id=800,
        guild_permissions=discord.Permissions(manage_guild=True),
    )
    plan = make_plan(
        roles=[
            {
                "temp_id": "team",
                "name": "Team",
                "permissions": discord.Permissions(administrator=True).value,
            }
        ]
    )

    result = await GuildReconciler().reconcile(guild, plan, actor=actor)

    assert not result.success
    assert "Actor cannot grant" in result.errors[0]
    guild.create_role.assert_not_awaited()


async def test_rate_guard_only_skips_name_and_topic_changes() -> None:
    guild = make_guild()
    channel = named_channel(discord.TextChannel, 500, "updates")
    channel.category_id = None
    channel.topic = "Previous"
    channel.nsfw = False
    channel.slowmode_delay = 0
    channel.overwrites = {}
    guild.get_channel.side_effect = {500: channel}.get
    rate_guard = SimpleNamespace(
        can_rename_channel=AsyncMock(return_value=False), record_channel_rename=AsyncMock()
    )
    plan = make_plan(channels=[{"id": 500, "name": "news", "topic": "New", "slowmode_delay": 10}])

    result = await GuildReconciler(rate_guard=rate_guard).reconcile(guild, plan)

    assert result.success
    assert result.skipped_rate_limited == 1
    assert result.channels_updated == 1
    rate_guard.can_rename_channel.assert_awaited_once_with(500)
    rate_guard.record_channel_rename.assert_not_awaited()
    assert channel.edit.await_args.kwargs["slowmode_delay"] == 10
    assert channel.edit.await_args.kwargs.keys() == {"slowmode_delay", "reason"}


async def test_missing_checkpoint_resources_are_not_created_again() -> None:
    guild = make_guild()
    plan = make_plan(
        roles=[{"temp_id": "team", "name": "Team"}],
        categories=[{"temp_id": "internal", "name": "Internal"}],
        channels=[{"temp_id": "updates", "name": "updates"}],
    )

    result = await GuildReconciler().reconcile(
        guild,
        plan,
        initial_role_id_map={"team": 300},
        initial_category_id_map={"internal": 400},
        initial_channel_id_map={"updates": 500},
    )

    assert not result.success
    assert len(result.errors) == 3
    guild.create_role.assert_not_awaited()
    guild.create_category.assert_not_awaited()
    guild.create_text_channel.assert_not_awaited()
