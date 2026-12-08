from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import discord
import pytest
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy.exc import SQLAlchemyError

from app.bot.client import VisionBotClient
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import GuildTreeSchema, ReconcileResultSchema


def make_job() -> ReconcileJobSchema:
    return ReconcileJobSchema(
        job_id="test-job",
        guild_id=100,
        actor_id=200,
        plan=GuildTreeSchema(guild_id=100, guild_name="Server"),
    )


async def test_worker_retries_when_audit_write_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    redis = Mock(spec=Redis)
    job = make_job()
    redis.xreadgroup = AsyncMock(
        return_value=[("stream", [("1-0", {"payload": job.model_dump_json()})])]
    )
    redis.xack = AsyncMock()
    bot = VisionBotClient(redis_client=redis)
    process = AsyncMock(side_effect=[SQLAlchemyError("offline"), None])
    monkeypatch.setattr(bot, "process_reconcile_job", process)

    async with bot:
        with pytest.raises(SQLAlchemyError):
            await bot.consume_stream_once()
        redis.xack.assert_not_awaited()
        assert await bot.consume_stream_once() == 1

    assert process.await_count == 2
    assert redis.xreadgroup.await_args.kwargs["streams"] == {"visionbot:reconcile_jobs": "0"}
    redis.xack.assert_awaited_once_with("visionbot:reconcile_jobs", "visionbot_workers", "1-0")


@pytest.mark.parametrize("status", [403, 500])
async def test_worker_does_not_use_cached_permissions_after_failed_rest_lookup(
    monkeypatch: pytest.MonkeyPatch, status: int
) -> None:
    bot = VisionBotClient()
    guild = Mock(spec=discord.Guild)
    exception_type = discord.Forbidden if status == 403 else discord.HTTPException
    guild.fetch_member.side_effect = exception_type(
        SimpleNamespace(status=status, reason="Unavailable"), "unavailable"
    )
    monkeypatch.setattr(bot, "get_guild", lambda _: guild)
    reconcile = AsyncMock()
    monkeypatch.setattr(bot.reconciler, "reconcile", reconcile)

    async with bot:
        if status == 403:
            assert not (await bot.process_reconcile_job(make_job())).success
        else:
            with pytest.raises(discord.HTTPException):
                await bot.process_reconcile_job(make_job())

    guild.get_member.assert_not_called()
    reconcile.assert_not_awaited()


async def test_worker_leaves_discord_unchanged_when_checkpoints_cannot_load(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = Mock(spec=Redis)
    redis.hgetall = AsyncMock(side_effect=RedisConnectionError("offline"))
    bot = VisionBotClient(redis_client=redis)
    guild = Mock(spec=discord.Guild)
    guild.fetch_member.return_value.guild_permissions = discord.Permissions(manage_guild=True)
    monkeypatch.setattr(bot, "get_guild", lambda _: guild)
    reconcile = AsyncMock()
    monkeypatch.setattr(bot.reconciler, "reconcile", reconcile)

    async with bot:
        with pytest.raises(RedisConnectionError):
            await bot.process_reconcile_job(make_job())

    reconcile.assert_not_awaited()


async def test_worker_only_emits_terminal_event_after_audit_is_saved(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bot = VisionBotClient()
    job = make_job()
    guild = Mock(spec=discord.Guild)
    guild.fetch_member.return_value.guild_permissions = discord.Permissions(manage_guild=True)
    monkeypatch.setattr(bot, "get_guild", lambda _: guild)
    result = ReconcileResultSchema(job_id=job.job_id, guild_id=job.guild_id, success=True)
    monkeypatch.setattr(bot.reconciler, "reconcile", AsyncMock(return_value=result))
    audit = AsyncMock(side_effect=[SQLAlchemyError("offline"), None])
    publish = AsyncMock()
    monkeypatch.setattr(bot, "_persist_audit_log", audit)
    monkeypatch.setattr(bot, "publish_reconcile_event", publish)

    async with bot:
        with pytest.raises(SQLAlchemyError):
            await bot.process_reconcile_job(job)
        publish.assert_not_awaited()
        assert await bot.process_reconcile_job(job) == result

    publish.assert_awaited_once()
    event = publish.await_args.args[0]
    assert event.terminal and event.level == "success"
