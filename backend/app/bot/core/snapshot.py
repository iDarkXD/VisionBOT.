"""Serializer converting a live discord.Guild into a strict GuildTreeSchema snapshot."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import discord

from app.schemas.structure import (
    CategorySchema,
    ChannelSchema,
    ChannelType,
    GuildTreeSchema,
    PermissionOverwriteSchema,
    RoleSchema,
)

_CHANNEL_TYPE_MAP: dict[discord.ChannelType, ChannelType] = {
    discord.ChannelType.text: "text",
    discord.ChannelType.voice: "voice",
    discord.ChannelType.news: "announcement",
    discord.ChannelType.stage_voice: "stage",
    discord.ChannelType.forum: "forum",
}


def _serialize_overwrites(
    overwrites: dict[discord.Role | discord.Member | discord.Object, discord.PermissionOverwrite],
) -> list[PermissionOverwriteSchema]:
    """Convert Discord channel overwrites into sorted PermissionOverwriteSchema entries."""
    serialized: list[PermissionOverwriteSchema] = []
    for target, overwrite in overwrites.items():
        allow_perms, deny_perms = overwrite.pair()
        if allow_perms.value == 0 and deny_perms.value == 0:
            continue

        if isinstance(target, discord.Role):
            target_type = "role"
        elif isinstance(target, discord.Member):
            target_type = "member"
        else:
            target_type = "role" if getattr(target, "type", None) is discord.Role else "member"

        serialized.append(
            PermissionOverwriteSchema(
                target_type=target_type,
                target_id=target.id,
                allow=allow_perms.value,
                deny=deny_perms.value,
            )
        )

    serialized.sort(key=lambda item: (item.target_type, item.target_id or 0))
    return serialized


def _serialize_role(role: discord.Role) -> RoleSchema:
    """Serialize a single discord.Role into RoleSchema."""
    is_default = role.is_default()
    return RoleSchema(
        id=role.id,
        name=role.name,
        color=role.color.value,
        permissions=role.permissions.value,
        hoist=role.hoist,
        mentionable=role.mentionable,
        position=role.position,
        is_default=is_default,
        managed=role.managed,
        protected=is_default or role.managed,
        delete=False,
    )


def _serialize_category(category: discord.CategoryChannel) -> CategorySchema:
    """Serialize a single discord.CategoryChannel into CategorySchema."""
    return CategorySchema(
        id=category.id,
        name=category.name,
        position=category.position,
        overwrites=_serialize_overwrites(category.overwrites),
        protected=False,
        delete=False,
    )


_SYSTEM_CHANNEL_ATTRS: tuple[str, ...] = (
    "system_channel",
    "rules_channel",
    "public_updates_channel",
    "safety_alerts_channel",
    "afk_channel",
    "widget_channel",
)


def _protected_channel_ids(guild: discord.Guild) -> set[int]:
    """Collect IDs of Discord system channels that must never be purged automatically."""
    protected: set[int] = set()
    for attr in _SYSTEM_CHANNEL_ATTRS:
        ch = getattr(guild, attr, None)
        ch_id = getattr(ch, "id", None)
        if isinstance(ch_id, int):
            protected.add(ch_id)
    return protected


def _serialize_channel(
    channel: discord.abc.GuildChannel,
    *,
    protected: bool = False,
) -> ChannelSchema | None:
    """Serialize a supported guild channel into ChannelSchema, returning None if unsupported."""
    mapped_type = _CHANNEL_TYPE_MAP.get(channel.type)
    if mapped_type is None:
        return None

    topic: str | None = getattr(channel, "topic", None)
    nsfw: bool = bool(getattr(channel, "nsfw", False))
    slowmode_delay: int = int(getattr(channel, "slowmode_delay", 0) or 0)
    bitrate: int | None = getattr(channel, "bitrate", None)
    user_limit: int | None = getattr(channel, "user_limit", None)

    return ChannelSchema(
        id=channel.id,
        name=channel.name,
        type=mapped_type,
        position=channel.position,
        category_id=channel.category_id,
        topic=topic,
        nsfw=nsfw,
        slowmode_delay=slowmode_delay,
        bitrate=bitrate,
        user_limit=user_limit,
        overwrites=_serialize_overwrites(channel.overwrites),
        protected=protected,
        delete=False,
    )


def capture_guild_snapshot(guild: discord.Guild) -> GuildTreeSchema:
    """Capture the complete declarative structure of a live Discord guild."""
    roles = [_serialize_role(role) for role in sorted(guild.roles, key=lambda r: r.position)]
    categories = [
        _serialize_category(category)
        for category in sorted(guild.categories, key=lambda c: c.position)
    ]

    protected_ids = _protected_channel_ids(guild)
    channels: list[ChannelSchema] = []
    non_category_channels: list[Any] = [
        ch for ch in guild.channels if not isinstance(ch, discord.CategoryChannel)
    ]
    for channel in sorted(non_category_channels, key=lambda ch: (ch.category_id or 0, ch.position)):
        serialized = _serialize_channel(channel, protected=channel.id in protected_ids)
        if serialized is not None:
            channels.append(serialized)

    return GuildTreeSchema(
        guild_id=guild.id,
        guild_name=guild.name,
        captured_at=datetime.now(UTC),
        roles=roles,
        categories=categories,
        channels=channels,
    )


def serialize_guild_to_json(guild: discord.Guild, *, indent: int = 2) -> str:
    """Capture a guild snapshot and return formatted JSON."""
    snapshot = capture_guild_snapshot(guild)
    return snapshot.model_dump_json(indent=indent)
