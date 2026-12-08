import asyncio
import os
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnectionError

from app.bot.core.rate_guard import RedisRateGuard


async def test_redis_outage_skips_rename() -> None:
    redis = Mock(spec=Redis)
    redis.eval = AsyncMock(side_effect=RedisConnectionError("offline"))

    assert not await RedisRateGuard(redis).reserve_channel_rename(100)


async def test_redis_reservations_are_atomic_and_expire() -> None:
    redis_url = os.getenv("VISIONBOT_QA_REDIS_URL")
    if not redis_url:
        pytest.skip("Requires VISIONBOT_QA_REDIS_URL")

    prefix = f"visionbot:qa:{uuid4().hex}"
    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        guard = RedisRateGuard(redis, key_prefix=prefix, window_seconds=1)
        try:
            outcomes = await asyncio.gather(*(guard.reserve_channel_rename(100) for _ in range(8)))
            assert sum(outcomes) == 2
            assert 0 < await redis.pttl(f"{prefix}:100") <= 1000
            assert await guard.remaining_renames(100) == 0
            await redis.pexpire(f"{prefix}:100", 25)
            await asyncio.sleep(0.075)
            assert not await redis.exists(f"{prefix}:100")
            assert await guard.reserve_channel_rename(100)
        finally:
            await redis.delete(f"{prefix}:100")
