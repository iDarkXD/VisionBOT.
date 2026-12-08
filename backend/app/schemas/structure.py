"""Strict Pydantic v2 schemas for Discord Guild Infrastructure-as-Code trees."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, model_validator

ChannelType = Literal["text", "voice", "announcement", "stage", "forum"]
OverwriteTargetType = Literal["role", "member"]
ReconcileEventLevel = Literal["info", "warning", "error", "success"]
DiscordSnowflake = Annotated[int, Field(gt=0), PlainSerializer(str, when_used="json")]
DiscordPermissionBits = Annotated[int, Field(ge=0), PlainSerializer(str, when_used="json")]


class StrictBaseModel(BaseModel):
    """Base model enforcing strict payload validation across all boundaries."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PermissionOverwriteSchema(StrictBaseModel):
    """Declarative representation of a Discord channel/category permission overwrite."""

    target_type: OverwriteTargetType
    target_id: DiscordSnowflake | None = None
    target_temp_id: str | None = Field(default=None, min_length=1, max_length=64)
    allow: DiscordPermissionBits = 0
    deny: DiscordPermissionBits = 0

    @model_validator(mode="after")
    def validate_target_reference(self) -> PermissionOverwriteSchema:
        """Ensure exactly one target identifier is provided and valid for its type."""
        has_id = self.target_id is not None
        has_temp = self.target_temp_id is not None
        if has_id == has_temp:
            raise ValueError(
                "PermissionOverwriteSchema requires exactly one of 'target_id' or 'target_temp_id'."
            )
        if self.target_type == "member" and self.target_temp_id is not None:
            raise ValueError("Member permission overwrites cannot use 'target_temp_id'.")
        return self


class RoleSchema(StrictBaseModel):
    """Declarative representation of a Discord guild role."""

    id: DiscordSnowflake | None = None
    temp_id: str | None = Field(default=None, min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=100)
    color: int = Field(default=0, ge=0, le=0xFFFFFF)
    permissions: DiscordPermissionBits = 0
    hoist: bool = False
    mentionable: bool = False
    position: int = Field(default=0, ge=0)
    is_default: bool = False
    managed: bool = False
    protected: bool = False
    delete: bool = False

    @model_validator(mode="after")
    def validate_identity(self) -> RoleSchema:
        """Ensure new roles carry a temp_id and deletions reference an existing id."""
        if self.delete and self.id is None:
            raise ValueError("Roles marked with delete=True must specify an existing 'id'.")
        if self.id is None and self.temp_id is None:
            raise ValueError("New roles (id=None) must specify a 'temp_id'.")
        return self


class CategorySchema(StrictBaseModel):
    """Declarative representation of a Discord category channel."""

    id: DiscordSnowflake | None = None
    temp_id: str | None = Field(default=None, min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=100)
    position: int = Field(default=0, ge=0)
    overwrites: list[PermissionOverwriteSchema] = Field(default_factory=list)
    protected: bool = False
    delete: bool = False

    @model_validator(mode="after")
    def validate_identity(self) -> CategorySchema:
        """Ensure new categories carry a temp_id and deletions reference an existing id."""
        if self.delete and self.id is None:
            raise ValueError("Categories marked with delete=True must specify an existing 'id'.")
        if self.id is None and self.temp_id is None:
            raise ValueError("New categories (id=None) must specify a 'temp_id'.")
        return self


class ChannelSchema(StrictBaseModel):
    """Declarative representation of a Discord guild channel."""

    id: DiscordSnowflake | None = None
    temp_id: str | None = Field(default=None, min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=100)
    type: ChannelType = "text"
    position: int = Field(default=0, ge=0)
    category_id: DiscordSnowflake | None = None
    category_temp_id: str | None = Field(default=None, min_length=1, max_length=64)
    topic: str | None = Field(default=None, max_length=1024)
    nsfw: bool = False
    slowmode_delay: int = Field(default=0, ge=0, le=21600)
    bitrate: int | None = Field(default=None, ge=8000, le=384000)
    user_limit: int | None = Field(default=None, ge=0, le=99)
    overwrites: list[PermissionOverwriteSchema] = Field(default_factory=list)
    protected: bool = False
    delete: bool = False

    @model_validator(mode="after")
    def validate_identity_and_parent(self) -> ChannelSchema:
        """Validate channel identity and mutually exclusive parent category references."""
        if self.delete and self.id is None:
            raise ValueError("Channels marked with delete=True must specify an existing 'id'.")
        if self.id is None and self.temp_id is None:
            raise ValueError("New channels (id=None) must specify a 'temp_id'.")
        if self.category_id is not None and self.category_temp_id is not None:
            raise ValueError("Channel cannot specify both 'category_id' and 'category_temp_id'.")
        return self


class GuildTreeSchema(StrictBaseModel):
    """Root declarative snapshot/plan representing a complete Discord guild structure."""

    schema_version: Literal["1.0"] = "1.0"
    guild_id: DiscordSnowflake
    guild_name: str = Field(min_length=1, max_length=100)
    captured_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    roles: list[RoleSchema] = Field(default_factory=list)
    categories: list[CategorySchema] = Field(default_factory=list)
    channels: list[ChannelSchema] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_references_and_uniqueness(self) -> GuildTreeSchema:
        """Validate uniqueness of IDs/temp_ids and integrity of cross-references."""
        role_ids: set[int] = set()
        role_temp_ids: set[str] = set()
        for role in self.roles:
            if role.id is not None:
                if role.id in role_ids:
                    raise ValueError(f"Duplicate role id: {role.id}")
                role_ids.add(role.id)
            if role.temp_id is not None:
                if role.temp_id in role_temp_ids:
                    raise ValueError(f"Duplicate role temp_id: {role.temp_id}")
                role_temp_ids.add(role.temp_id)

        category_ids: set[int] = set()
        category_temp_ids: set[str] = set()
        for category in self.categories:
            if category.id is not None:
                if category.id in category_ids:
                    raise ValueError(f"Duplicate category id: {category.id}")
                category_ids.add(category.id)
            if category.temp_id is not None:
                if category.temp_id in category_temp_ids:
                    raise ValueError(f"Duplicate category temp_id: {category.temp_id}")
                category_temp_ids.add(category.temp_id)
            for overwrite in category.overwrites:
                if (
                    overwrite.target_temp_id is not None
                    and overwrite.target_temp_id not in role_temp_ids
                ):
                    raise ValueError(
                        f"Category '{category.name}' references unknown role temp_id "
                        f"'{overwrite.target_temp_id}'."
                    )

        channel_ids: set[int] = set()
        channel_temp_ids: set[str] = set()
        for channel in self.channels:
            if channel.id is not None:
                if channel.id in channel_ids:
                    raise ValueError(f"Duplicate channel id: {channel.id}")
                channel_ids.add(channel.id)
            if channel.temp_id is not None:
                if channel.temp_id in channel_temp_ids:
                    raise ValueError(f"Duplicate channel temp_id: {channel.temp_id}")
                channel_temp_ids.add(channel.temp_id)
            if (
                channel.category_temp_id is not None
                and channel.category_temp_id not in category_temp_ids
            ):
                raise ValueError(
                    f"Channel '{channel.name}' references unknown category_temp_id "
                    f"'{channel.category_temp_id}'."
                )
            for overwrite in channel.overwrites:
                if (
                    overwrite.target_temp_id is not None
                    and overwrite.target_temp_id not in role_temp_ids
                ):
                    raise ValueError(
                        f"Channel '{channel.name}' references unknown role temp_id "
                        f"'{overwrite.target_temp_id}'."
                    )

        return self


class ReconcileEventSchema(StrictBaseModel):
    """Structured progress event emitted during DAG reconciliation."""

    job_id: str = Field(min_length=1, max_length=64)
    guild_id: DiscordSnowflake
    phase: int = Field(ge=0, le=6)
    level: ReconcileEventLevel
    message: str = Field(min_length=1, max_length=500)
    terminal: bool = False
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))


class ReconcileResultSchema(StrictBaseModel):
    """Final execution summary returned by the DAG reconciliation engine."""

    job_id: str = Field(min_length=1, max_length=64)
    guild_id: DiscordSnowflake
    success: bool
    roles_created: int = Field(default=0, ge=0)
    roles_updated: int = Field(default=0, ge=0)
    roles_deleted: int = Field(default=0, ge=0)
    categories_created: int = Field(default=0, ge=0)
    categories_updated: int = Field(default=0, ge=0)
    categories_deleted: int = Field(default=0, ge=0)
    channels_created: int = Field(default=0, ge=0)
    channels_updated: int = Field(default=0, ge=0)
    channels_deleted: int = Field(default=0, ge=0)
    skipped_rate_limited: int = Field(default=0, ge=0)
    role_id_map: dict[str, DiscordSnowflake] = Field(default_factory=dict)
    category_id_map: dict[str, DiscordSnowflake] = Field(default_factory=dict)
    channel_id_map: dict[str, DiscordSnowflake] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
