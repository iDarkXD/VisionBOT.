"""Strict Pydantic v2 schemas for Redis Stream jobs and dynamic guild module settings."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.structure import DiscordSnowflake, GuildTreeSchema, StrictBaseModel

JobSource = Literal["api_deploy", "api_rollback", "bot_command"]


class ReconcileJobSchema(StrictBaseModel):
    """Payload enqueued in Redis Stream `visionbot:reconcile_jobs`."""

    job_id: str = Field(min_length=1, max_length=64)
    guild_id: DiscordSnowflake
    actor_id: DiscordSnowflake
    source: JobSource = "api_deploy"
    snapshot_id: str | None = Field(default=None, min_length=1, max_length=64)
    plan: GuildTreeSchema
    requested_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    @model_validator(mode="after")
    def validate_guild_alignment(self) -> ReconcileJobSchema:
        """Ensure outer job guild_id matches the embedded plan guild_id."""
        if self.plan.guild_id != self.guild_id:
            raise ValueError(
                f"Job guild_id ({self.guild_id}) does not match plan.guild_id "
                f"({self.plan.guild_id})."
            )
        return self


class ModerationSettingsSchema(StrictBaseModel):
    """Dynamic settings stored under guilds.settings['moderation']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    blocked_words: list[str] = Field(default_factory=list)
    block_invites: bool = False
    max_mentions: int = Field(default=0, ge=0, le=50)
    auto_delete_violations: bool = True
    exempt_role_ids: list[DiscordSnowflake] = Field(default_factory=list)


class LogsSettingsSchema(StrictBaseModel):
    """Dynamic settings stored under guilds.settings['logs']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    track_messages: bool = True
    track_members: bool = True
    track_channels: bool = True
    track_roles: bool = True
