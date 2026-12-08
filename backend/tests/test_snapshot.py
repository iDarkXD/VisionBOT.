from datetime import UTC
from unittest.mock import Mock

import discord

from app.bot.core.snapshot import capture_guild_snapshot, serialize_guild_to_json
from app.schemas.structure import GuildTreeSchema


def test_snapshot_preserves_structure_and_permissions() -> None:
    guild = Mock(spec=discord.Guild, id=100)
    guild.name = "Server"
    default = Mock(
        spec=discord.Role,
        id=100,
        position=0,
        color=discord.Colour.default(),
        permissions=discord.Permissions.none(),
        hoist=False,
        mentionable=False,
        managed=False,
    )
    default.name = "@everyone"
    default.is_default.return_value = True
    managed = Mock(
        spec=discord.Role,
        id=101,
        position=2,
        color=discord.Colour.blue(),
        permissions=discord.Permissions(send_messages=True),
        hoist=True,
        mentionable=False,
        managed=True,
    )
    managed.name = "Integration"
    managed.is_default.return_value = False
    guild.roles = [managed, default]
    category = Mock(
        spec=discord.CategoryChannel,
        id=200,
        position=1,
        overwrites={default: discord.PermissionOverwrite(view_channel=False)},
    )
    category.name = "Internal"
    announcement = Mock(
        spec=discord.TextChannel,
        id=201,
        type=discord.ChannelType.news,
        position=0,
        category_id=200,
        topic="Updates",
        nsfw=False,
        slowmode_delay=3,
        overwrites={
            discord.Object(300, type=discord.Member): discord.PermissionOverwrite(
                view_channel=True
            ),
            managed: discord.PermissionOverwrite(),
        },
    )
    announcement.name = "updates"
    unsupported = Mock(type=discord.ChannelType.media, category_id=None, position=0)
    guild.categories = [category]
    guild.channels = [announcement, unsupported, category]

    tree = capture_guild_snapshot(guild)

    assert tree.captured_at.tzinfo == UTC
    assert [(role.id, role.protected) for role in tree.roles] == [(100, True), (101, True)]
    assert tree.roles[1].permissions == discord.Permissions(send_messages=True).value
    assert tree.categories[0].overwrites[0].deny == discord.Permissions(view_channel=True).value
    assert len(tree.channels) == 1
    channel = tree.channels[0]
    assert (channel.type, channel.category_id, channel.topic, channel.slowmode_delay) == (
        "announcement",
        200,
        "Updates",
        3,
    )
    assert [(item.target_type, item.target_id) for item in channel.overwrites] == [("member", 300)]
    assert channel.overwrites[0].allow == discord.Permissions(view_channel=True).value
    decoded = GuildTreeSchema.model_validate_json(serialize_guild_to_json(guild))
    assert decoded.model_dump(exclude={"captured_at"}) == tree.model_dump(exclude={"captured_at"})
