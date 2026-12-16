"""Strict Pydantic v2 request/response schemas for the FastAPI control plane."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import Field

from app.schemas.jobs import (
    AntiNukeSettingsSchema,
    AntiRaidSettingsSchema,
    LogsSettingsSchema,
    ModerationSettingsSchema,
)
from app.schemas.structure import (
    DiscordPermissionBits,
    DiscordSnowflake,
    GuildTreeSchema,
    StrictBaseModel,
)


class AuthenticatedUserSchema(StrictBaseModel):
    """Authenticated Discord user identity encoded in VisionBOT JWTs."""

    user_id: DiscordSnowflake
    username: str = Field(min_length=1, max_length=100)
    avatar: str | None = Field(default=None, max_length=128)


class DiscordCodeExchangeRequest(StrictBaseModel):
    """OAuth2 authorization code exchange payload."""

    code: str = Field(min_length=1, max_length=256)
    redirect_uri: str | None = Field(default=None, min_length=1, max_length=512)


class DiscordTokenSessionRequest(StrictBaseModel):
    """Exchange a Discord OAuth2 user access token (e.g. from Auth.js) for a VisionBOT JWT."""

    discord_access_token: str = Field(min_length=1, max_length=512)


class AuthTokenResponse(StrictBaseModel):
    """JWT authentication response returned to the dashboard."""

    access_token: str = Field(min_length=1)
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(gt=0)
    user: AuthenticatedUserSchema


class GuildSummarySchema(StrictBaseModel):
    """Summary of an administrable Discord guild."""

    id: DiscordSnowflake
    name: str = Field(min_length=1, max_length=100)
    icon: str | None = None
    owner: bool = False
    permissions: DiscordPermissionBits = 0


class SnapshotSummarySchema(StrictBaseModel):
    """Metadata summary for a stored PostgreSQL guild snapshot."""

    id: UUID
    guild_id: DiscordSnowflake
    kind: str = Field(min_length=1, max_length=32)
    label: str | None = None
    created_by: DiscordSnowflake | None = None
    created_at: datetime


class CreateSnapshotRequestSchema(StrictBaseModel):
    """Optional metadata when capturing a manual snapshot from the dashboard."""

    label: str | None = Field(default=None, max_length=128)


class DeployRequestSchema(StrictBaseModel):
    """Declarative deployment request payload."""

    plan: GuildTreeSchema
    label: str | None = Field(default=None, max_length=128)


class RollbackRequestSchema(StrictBaseModel):
    """Optional metadata for a rollback request."""

    label: str | None = Field(default=None, max_length=128)


class DeployAcceptedResponse(StrictBaseModel):
    """202 Accepted response returned when a reconciliation job is enqueued."""

    job_id: str = Field(min_length=1, max_length=64)
    guild_id: DiscordSnowflake
    pre_deploy_snapshot_id: UUID
    status: Literal["queued"] = "queued"
    ws_url: str = Field(min_length=1, max_length=256)


class GuildSettingsUpdateSchema(StrictBaseModel):
    """Payload to update dynamic JSONB module settings for a guild."""

    moderation: ModerationSettingsSchema | None = None
    antiraid: AntiRaidSettingsSchema | None = None
    antinuke: AntiNukeSettingsSchema | None = None
    logs: LogsSettingsSchema | None = None


class GuildSettingsResponseSchema(StrictBaseModel):
    """Validated dynamic JSONB module settings returned for a guild."""

    moderation: ModerationSettingsSchema = Field(default_factory=ModerationSettingsSchema)
    antiraid: AntiRaidSettingsSchema = Field(default_factory=AntiRaidSettingsSchema)
    antinuke: AntiNukeSettingsSchema = Field(default_factory=AntiNukeSettingsSchema)
    logs: LogsSettingsSchema = Field(default_factory=LogsSettingsSchema)


class SnapshotDetailSchema(StrictBaseModel):
    """Full stored snapshot payload including the captured GuildTreeSchema."""

    id: UUID
    guild_id: DiscordSnowflake
    created_by: DiscordSnowflake
    label: str
    created_at: datetime
    tree: GuildTreeSchema


class GuildMemberSummarySchema(StrictBaseModel):
    """Serialized live guild member record for role & moderation management."""

    user_id: DiscordSnowflake
    username: str = Field(min_length=1, max_length=100)
    display_name: str = Field(min_length=1, max_length=100)
    avatar: str | None = Field(default=None, max_length=128)
    bot: bool = False
    role_ids: list[DiscordSnowflake] = Field(default_factory=list)
    joined_at: datetime | None = None
    communication_disabled_until: datetime | None = None


class MemberRolesUpdateSchema(StrictBaseModel):
    """Desired role assignments for a single guild member."""

    role_ids: list[DiscordSnowflake] = Field(default_factory=list, max_length=250)
    reason: str | None = Field(default=None, max_length=512)


class MemberTimeoutRequestSchema(StrictBaseModel):
    """Timeout duration in minutes (0 clears an active timeout)."""

    duration_minutes: int = Field(ge=0, le=40320)
    reason: str | None = Field(default=None, max_length=512)


ModCaseAction = Literal[
    "warn",
    "timeout",
    "quarantine",
    "kick",
    "ban",
    "unquarantine",
    "unban",
    "automod",
]


class ModerationCaseSchema(StrictBaseModel):
    """Serialized numbered moderation case record."""

    id: UUID
    guild_id: DiscordSnowflake
    case_number: int
    target_user_id: DiscordSnowflake
    moderator_id: DiscordSnowflake | None = None
    action: str
    reason: str | None = None
    strikes: int
    active: bool
    expires_at: datetime | None = None
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class CreateModerationCaseRequestSchema(StrictBaseModel):
    """Request to create a moderation case and optionally enforce an action."""

    target_user_id: DiscordSnowflake
    action: ModCaseAction = "warn"
    reason: str | None = Field(default=None, max_length=512)
    strikes: int = Field(default=1, ge=0, le=20)
    duration_minutes: int | None = Field(default=None, ge=0, le=40320)
    execute_action: bool = True


class UpdateModerationCaseRequestSchema(StrictBaseModel):
    """Request to revoke or update the reason of a moderation case."""

    active: bool | None = None
    reason: str | None = Field(default=None, max_length=512)


class PanicLockdownRequestSchema(StrictBaseModel):
    """Request to activate or deactivate reversible Wick-style Panic Lockdown."""

    enable: bool
    slowmode_seconds: int | None = Field(default=None, ge=0, le=21600)


class PanicLockdownResponseSchema(StrictBaseModel):
    """Summary of reversible Panic Lockdown execution."""

    panic_active: bool
    channels_updated: int
    slowmode_seconds: int
    message: str


class AuditLogEntrySchema(StrictBaseModel):
    """Serialized PostgreSQL audit log record for guild inspection."""

    id: UUID
    guild_id: DiscordSnowflake
    actor_id: DiscordSnowflake | None = None
    job_id: str | None = None
    action: str
    status: str
    summary: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
