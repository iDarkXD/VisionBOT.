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


AntiRaidAction = Literal["alert", "quarantine", "kick", "ban", "lockdown"]
ModRuleAction = Literal[
    "log",
    "delete",
    "delete_warn",
    "timeout",
    "quarantine",
    "kick",
    "ban",
]
EscalationAction = Literal["timeout", "quarantine", "kick", "ban"]
AntiNukePunishment = Literal["alert", "strip_roles", "quarantine", "kick", "ban"]


class StrikeEscalationRuleSchema(StrictBaseModel):
    """Automatic punishment rule evaluated when active strike count reaches threshold."""

    threshold: int = Field(ge=1, le=50)
    action: EscalationAction = "timeout"
    duration_minutes: int = Field(default=10, ge=0, le=40320)


class ModerationSettingsSchema(StrictBaseModel):
    """Dynamic settings stored under guilds.settings['moderation']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    blocked_words: list[str] = Field(default_factory=list)
    severe_blocked_words: list[str] = Field(default_factory=list)
    anti_evasion_enabled: bool = True
    block_invites: bool = False
    block_links: bool = False
    allowed_link_domains: list[str] = Field(default_factory=list, max_length=100)
    block_url_shorteners: bool = False
    block_phishing_domains: bool = False
    blocked_file_extensions: list[str] = Field(default_factory=list, max_length=50)
    max_mentions: int = Field(default=0, ge=0, le=50)
    spam_max_messages: int = Field(default=0, ge=0, le=50)
    spam_window_seconds: int = Field(default=5, ge=2, le=60)
    block_duplicate_messages: bool = False
    max_caps_percent: int = Field(default=0, ge=0, le=100)
    max_emojis: int = Field(default=0, ge=0, le=50)
    max_newlines: int = Field(default=0, ge=0, le=40)
    block_zalgo: bool = False
    auto_delete_violations: bool = True
    auto_timeout_minutes: int = Field(default=0, ge=0, le=40320)
    word_action: ModRuleAction = "delete_warn"
    link_action: ModRuleAction = "delete_warn"
    spam_action: ModRuleAction = "delete_warn"
    strike_expiry_days: int = Field(default=30, ge=1, le=365)
    escalation_rules: list[StrikeEscalationRuleSchema] = Field(default_factory=list, max_length=10)
    exempt_role_ids: list[DiscordSnowflake] = Field(default_factory=list)
    exempt_channel_ids: list[DiscordSnowflake] = Field(default_factory=list)


class AntiRaidSettingsSchema(StrictBaseModel):
    """Dynamic settings stored under guilds.settings['antiraid']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    quarantine_role_id: DiscordSnowflake | None = None
    verified_role_id: DiscordSnowflake | None = None
    verification_channel_id: DiscordSnowflake | None = None
    join_threshold: int = Field(default=6, ge=2, le=100)
    join_window_seconds: int = Field(default=10, ge=2, le=300)
    min_account_age_hours: int = Field(default=0, ge=0, le=8760)
    block_no_avatar: bool = False
    detect_username_clones: bool = False
    clone_threshold: int = Field(default=3, ge=2, le=20)
    action: AntiRaidAction = "alert"
    lockdown_slowmode_seconds: int = Field(default=15, ge=0, le=21600)
    panic_active: bool = False
    panic_pause_invites: bool = True
    panic_lock_channels: bool = True
    panic_auto_unlock_minutes: int = Field(default=15, ge=0, le=1440)
    exempt_role_ids: list[DiscordSnowflake] = Field(default_factory=list)


class AntiNukeSettingsSchema(StrictBaseModel):
    """Wick-style internal Anti-Nuke defense settings under guilds.settings['antinuke']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    quarantine_role_id: DiscordSnowflake | None = None
    punishment: AntiNukePunishment = "quarantine"
    window_seconds: int = Field(default=60, ge=10, le=600)
    max_channel_deletes: int = Field(default=2, ge=1, le=50)
    max_channel_creates: int = Field(default=4, ge=1, le=50)
    max_role_deletes: int = Field(default=2, ge=1, le=50)
    max_bans: int = Field(default=3, ge=1, le=50)
    max_kicks: int = Field(default=3, ge=1, le=50)
    max_webhooks: int = Field(default=2, ge=1, le=50)
    block_unauthorized_bots: bool = True
    block_dangerous_role_grants: bool = True
    auto_panic_on_nuke: bool = True
    trusted_user_ids: list[DiscordSnowflake] = Field(default_factory=list)
    trusted_role_ids: list[DiscordSnowflake] = Field(default_factory=list)
    trusted_bot_ids: list[DiscordSnowflake] = Field(default_factory=list)


class LogsSettingsSchema(StrictBaseModel):
    """Dynamic settings stored under guilds.settings['logs']."""

    enabled: bool = False
    log_channel_id: DiscordSnowflake | None = None
    message_log_channel_id: DiscordSnowflake | None = None
    member_log_channel_id: DiscordSnowflake | None = None
    server_log_channel_id: DiscordSnowflake | None = None
    voice_log_channel_id: DiscordSnowflake | None = None
    track_messages: bool = True
    track_message_sends: bool = False
    track_message_bulk_delete: bool = True
    track_members: bool = True
    track_member_updates: bool = True
    track_bans: bool = True
    track_channels: bool = True
    track_roles: bool = True
    track_voice: bool = True
    track_interactions: bool = True
