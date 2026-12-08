"""Strict Pydantic v2 request/response schemas for the FastAPI control plane."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.jobs import LogsSettingsSchema, ModerationSettingsSchema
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
    logs: LogsSettingsSchema | None = None
