"""Redis short-TTL cache helpers for dynamic guild module settings."""

from __future__ import annotations

import json
import logging
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = logging.getLogger("visionbot.settings_cache")

SETTINGS_CACHE_TTL_SECONDS = 30


def guild_settings_cache_key(guild_id: int) -> str:
    """Return Redis key storing cached Guild.settings JSON for a guild."""
    return f"visionbot:guild_settings:{guild_id}"


async def get_cached_guild_settings(redis: Redis | None, guild_id: int) -> dict[str, Any] | None:
    """Read cached guild settings dict from Redis, failing open on errors."""
    if redis is None:
        return None
    try:
        raw = await redis.get(guild_settings_cache_key(guild_id))
    except RedisError as exc:
        logger.warning("Redis error reading settings cache for guild %s: %s", guild_id, exc)
        return None
    if not isinstance(raw, str) or not raw:
        return None
    try:
        parsed = json.loads(raw)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


async def set_cached_guild_settings(
    redis: Redis | None,
    guild_id: int,
    settings_dict: dict[str, Any],
) -> None:
    """Store guild settings dict in Redis with a short TTL."""
    if redis is None:
        return
    try:
        await redis.set(
            guild_settings_cache_key(guild_id),
            json.dumps(settings_dict),
            ex=SETTINGS_CACHE_TTL_SECONDS,
        )
    except RedisError as exc:
        logger.warning("Redis error writing settings cache for guild %s: %s", guild_id, exc)


async def invalidate_cached_guild_settings(redis: Redis | None, guild_id: int) -> None:
    """Invalidate cached guild settings when updated through the control plane."""
    if redis is None:
        return
    try:
        await redis.delete(guild_settings_cache_key(guild_id))
    except RedisError as exc:
        logger.warning("Redis error invalidating settings cache for guild %s: %s", guild_id, exc)
