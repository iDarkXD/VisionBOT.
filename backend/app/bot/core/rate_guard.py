"""Redis-backed rate guard protecting Discord's 2-per-10-minute channel rename/topic limit."""

from __future__ import annotations

import logging

from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = logging.getLogger("visionbot.rate_guard")

DEFAULT_MAX_CHANNEL_RENAMES = 2
DEFAULT_WINDOW_SECONDS = 600
KEY_PREFIX = "visionbot:rate_guard:channel_rename"

_RESERVE_RENAME = """
local raw = redis.call('GET', KEYS[1])
local count = raw and tonumber(raw) or 0
if raw and not tonumber(raw) then return 0 end
if count < 0 or count >= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], count + 1, 'EX', ARGV[2])
return 1
"""


class RedisRateGuard:
    """Tracks per-channel rename/topic mutations in Redis with a sliding/fixed 600s TTL."""

    def __init__(
        self,
        redis: Redis,
        *,
        max_edits: int = DEFAULT_MAX_CHANNEL_RENAMES,
        window_seconds: int = DEFAULT_WINDOW_SECONDS,
        key_prefix: str = KEY_PREFIX,
    ) -> None:
        if max_edits < 1:
            raise ValueError("max_edits must be >= 1")
        if window_seconds < 1:
            raise ValueError("window_seconds must be >= 1")
        self._redis = redis
        self._max_edits = max_edits
        self._window_seconds = window_seconds
        self._key_prefix = key_prefix

    def _key(self, channel_id: int) -> str:
        """Build Redis key for a specific channel."""
        return f"{self._key_prefix}:{channel_id}"

    async def reserve_channel_rename(self, channel_id: int) -> bool:
        """Atomically reserve an attempt and expire the counter after its last reservation."""
        try:
            return bool(
                await self._redis.eval(
                    _RESERVE_RENAME, 1, self._key(channel_id), self._max_edits, self._window_seconds
                )
            )
        except RedisError:
            logger.exception("Could not reserve a rename for channel %s", channel_id)
            return False

    async def can_rename_channel(self, channel_id: int) -> bool:
        """Return True if the channel is below the 2-edits-per-10-minutes Discord limit."""
        key = self._key(channel_id)
        try:
            raw_count = await self._redis.get(key)
        except RedisError as exc:
            logger.error(
                "Redis error checking rate guard for channel %s: %s",
                channel_id,
                exc,
                extra={"channel_id": channel_id},
            )
            return False

        if raw_count is None:
            return True

        try:
            current = int(raw_count)
        except (TypeError, ValueError):
            logger.warning(
                "Corrupted rate guard value '%s' for channel %s; failing safe.",
                raw_count,
                channel_id,
                extra={"channel_id": channel_id},
            )
            return False

        return current < self._max_edits

    async def record_channel_rename(self, channel_id: int) -> int:
        """Increment rename counter for channel_id and ensure the 600s TTL is set."""
        key = self._key(channel_id)
        try:
            pipe = self._redis.pipeline()
            pipe.incr(key)
            pipe.ttl(key)
            count_raw, ttl_raw = await pipe.execute()
            count = int(count_raw)
            ttl = int(ttl_raw)
            if count == 1 or ttl < 0:
                await self._redis.expire(key, self._window_seconds)
            return count
        except RedisError as exc:
            logger.error(
                "Redis error recording channel rename for channel %s: %s",
                channel_id,
                exc,
                extra={"channel_id": channel_id},
            )
            return self._max_edits

    async def remaining_renames(self, channel_id: int) -> int:
        """Return how many rename/topic edits remain in the current window."""
        key = self._key(channel_id)
        try:
            raw_count = await self._redis.get(key)
        except RedisError as exc:
            logger.error("Redis error reading remaining renames for %s: %s", channel_id, exc)
            return 0
        if raw_count is None:
            return self._max_edits
        try:
            used = int(raw_count)
        except (TypeError, ValueError):
            return 0
        return max(0, self._max_edits - used)

    async def ttl_seconds(self, channel_id: int) -> int:
        """Return remaining TTL in seconds for the channel rate-limit window (0 if expired)."""
        key = self._key(channel_id)
        try:
            ttl = int(await self._redis.ttl(key))
        except RedisError as exc:
            logger.error("Redis error reading TTL for channel %s: %s", channel_id, exc)
            return 0
        return max(0, ttl)
