"""FastAPI dependency providers for Discord REST client, Redis, and DB sessions."""

from __future__ import annotations

from fastapi import Request
from redis.asyncio import Redis

from app.api.discord_rest import DiscordRestClient
from app.db.session import get_redis_client


def job_guild_key(job_id: str) -> str:
    """Redis key tying a job's progress stream to its authorized guild."""
    return f"visionbot:job_guild:{job_id}"


def get_discord_client(request: Request) -> DiscordRestClient:
    """Return the lifespan-managed DiscordRestClient attached to app.state."""
    return request.app.state.discord_client


def get_redis(request: Request) -> Redis:
    """Return the lifespan-managed Redis client (falling back to singleton)."""
    redis_client: Redis | None = getattr(request.app.state, "redis", None)
    if redis_client is not None:
        return redis_client
    return get_redis_client()
