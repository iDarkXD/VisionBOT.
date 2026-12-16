"""Unified Pydantic Settings v2 configuration for VisionBOT."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


class Settings(BaseSettings):
    """Typed environment settings shared by FastAPI, Alembic, and the Discord bot."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Runtime
    environment: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = "INFO"

    # Discord Bot & OAuth2
    discord_bot_token: str = ""
    discord_client_id: str = ""
    discord_client_secret: str = ""
    discord_redirect_uri: str = "http://localhost:3000/api/auth/callback/discord"
    discord_owner_ids: str = ""
    discord_sync_commands_on_startup: bool = True

    # PostgreSQL 16
    postgres_user: str = "visionbot"
    postgres_password: str = "visionbot_dev_password"
    postgres_db: str = "visionbot"
    postgres_host: str = "localhost"
    postgres_port: int = Field(default=5432, ge=1, le=65535)
    database_url: str | None = None

    # Redis 7
    redis_host: str = "localhost"
    redis_port: int = Field(default=6379, ge=1, le=65535)
    redis_db: int = Field(default=0, ge=0, le=15)
    redis_password: str = ""
    redis_url: str | None = None
    redis_reconcile_stream: str = "visionbot:reconcile_jobs"
    redis_reconcile_dlq_stream: str = "visionbot:reconcile_dlq"
    redis_reconcile_group: str = "visionbot_workers"
    redis_reconcile_consumer: str = "visionbot_worker_1"
    redis_reconcile_max_deliveries: int = Field(default=10, ge=1, le=1000)

    # FastAPI & JWT
    api_host: str = "0.0.0.0"
    api_port: int = Field(default=8000, ge=1, le=65535)
    jwt_secret_key: str = Field(default="", repr=False)
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    jwt_expire_minutes: int = Field(default=60, ge=5, le=10080)
    cors_origins: str = "http://localhost:3000"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def sqlalchemy_database_url(self) -> str:
        """Return async SQLAlchemy PostgreSQL URL."""
        if self.database_url:
            return self.database_url
        return URL.create(
            "postgresql+asyncpg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        ).render_as_string(hide_password=False)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def resolved_redis_url(self) -> str:
        """Return async Redis connection URL."""
        if self.redis_url:
            return self.redis_url
        auth = f":{self.redis_password}@" if self.redis_password else ""
        return f"redis://{auth}{self.redis_host}:{self.redis_port}/{self.redis_db}"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def parsed_owner_ids(self) -> set[int]:
        """Parse comma-separated Discord owner IDs into a set of integers."""
        owners: set[int] = set()
        for token in self.discord_owner_ids.split(","):
            cleaned = token.strip()
            if cleaned.isdigit():
                owners.add(int(cleaned))
        return owners

    @computed_field  # type: ignore[prop-decorator]
    @property
    def parsed_cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached singleton Settings instance."""
    return Settings()
