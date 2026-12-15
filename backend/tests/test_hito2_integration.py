import json
import os
from collections.abc import AsyncIterator
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import discord
import pytest
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.rollback import build_rollback_plan
from app.bot.client import (
    JOB_INTENT_KEY_PREFIX,
    JOB_MAP_KEY_PREFIX,
    VisionBotClient,
    reconcile_events_channel,
)
from app.bot.cogs.logs import LogsCog
from app.bot.cogs.moderation import ModerationCog
from app.bot.cogs.structure import StructureCog
from app.bot.core.reconciler import CreationRecoveryPendingError
from app.core.reconcile_events import latest_reconcile_event_key
from app.db.models import AuditLog, Guild, GuildSnapshot
from app.db.repository import load_resource_mappings
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import ChannelSchema, GuildTreeSchema, ReconcileEventSchema


async def test_snapshot_and_dynamic_modules_persist_in_postgres(
    migrated_database: async_sessionmaker[AsyncSession],
) -> None:
    bot = VisionBotClient(session_factory=migrated_database)
    actor = Mock(spec=discord.Member, id=200)
    actor.guild_permissions = discord.Permissions(manage_guild=True)
    actor.roles = []
    actor.bot = False
    guild = Mock(spec=discord.Guild, id=100, icon=None)
    guild.name = "Server"
    guild.roles = []
    guild.categories = []
    guild.channels = []
    interaction = Mock(spec=discord.Interaction, guild=guild, user=actor)
    interaction.response = Mock(spec=discord.InteractionResponse)
    interaction.followup = Mock(spec=discord.Webhook)
    message = Mock(spec=discord.Message, id=300, author=actor, guild=guild, content="FORBIDDEN")
    message.channel = Mock(id=400)
    message.mentions = []
    message.role_mentions = []

    async with bot:
        cog = StructureCog(bot)
        await cog.snapshot_command.callback(cog, interaction)
        interaction.followup.send.await_args.kwargs["file"].close()
        moderation = ModerationCog(bot)
        logs = LogsCog(bot)
        await moderation.on_message(message)
        await logs.on_message_delete(message)
        message.delete.assert_not_awaited()
        async with migrated_database.begin() as session:
            db_guild = await session.get(Guild, 100)
            db_guild.settings = {
                "moderation": {"enabled": True, "blocked_words": ["forbidden"]},
                "logs": {"enabled": True, "track_messages": True},
            }
        await moderation.on_message(message)
        await logs.on_message_delete(message)
        message.delete.assert_awaited_once()

    async with migrated_database() as session:
        snapshot = await session.scalar(select(GuildSnapshot))
        assert snapshot.kind == "manual"
        assert snapshot.created_by == actor.id
        assert GuildTreeSchema.model_validate(snapshot.tree).guild_id == guild.id
        actions = set(await session.scalars(select(AuditLog.action)))
        assert actions == {"moderation_automod", "log_message_delete"}


async def test_worker_recovers_pending_stream_and_reuses_checkpoint(
    migrated_database: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    redis_url = os.getenv("VISIONBOT_QA_REDIS_URL")
    if not redis_url:
        pytest.skip("Requires VISIONBOT_QA_REDIS_URL")

    guild = Mock(spec=discord.Guild, id=100, icon=None)
    guild.name = "Server"
    actor = Mock(spec=discord.Member, id=200)
    actor.guild_permissions = discord.Permissions(manage_guild=True)
    guild.fetch_member.return_value = actor
    channel = Mock(spec=discord.TextChannel, id=300, position=0, category_id=None)
    channel.name = "qa"
    channel.topic = None
    channel.nsfw = False
    channel.slowmode_delay = 0
    channel.overwrites = {}
    guild.create_text_channel.return_value = channel
    guild.get_channel.return_value = None
    job_id = uuid4().hex
    stream = f"visionbot:qa:{job_id}"
    job = ReconcileJobSchema(
        job_id=job_id,
        guild_id=guild.id,
        actor_id=actor.id,
        plan=GuildTreeSchema(
            guild_id=guild.id,
            guild_name=guild.name,
            channels=[ChannelSchema(temp_id="new", name="qa")],
        ),
    )
    checkpoint = f"{JOB_MAP_KEY_PREFIX}:{job_id}"

    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        bot = VisionBotClient(
            redis_client=redis, session_factory=migrated_database, stream_name=stream
        )
        monkeypatch.setattr(bot, "get_guild", lambda _: guild)
        async with bot, redis.pubsub() as subscriber:
            try:
                await bot._ensure_consumer_group()
                await bot._ensure_consumer_group()
                await subscriber.subscribe(reconcile_events_channel(job_id))
                assert (await subscriber.get_message(timeout=2))["type"] == "subscribe"
                await redis.xadd(stream, {"payload": job.model_dump_json()})
                await redis.xreadgroup("visionbot_workers", "visionbot_worker_1", {stream: ">"})
                assert await bot.consume_stream_once(block_ms=0) == 1
                assert (await redis.xpending(stream, "visionbot_workers"))["pending"] == 0
                assert await redis.hget(checkpoint, "channel:new") == str(channel.id)
                assert 0 < await redis.ttl(checkpoint) <= 86400
                message = await subscriber.get_message(timeout=2)
                assert ReconcileEventSchema.model_validate_json(message["data"]).job_id == job_id

                guild.get_channel.return_value = channel
                await redis.xadd(stream, {"payload": job.model_dump_json()})
                assert await bot.consume_stream_once(block_ms=0) == 1
                guild.create_text_channel.assert_awaited_once()
            finally:
                await redis.delete(stream, checkpoint, latest_reconcile_event_key(job_id))

    async with migrated_database() as session:
        entry = (await session.scalars(select(AuditLog).where(AuditLog.job_id == job_id))).one()
        assert entry.status == "success"


async def test_worker_processes_new_job_while_pending_job_is_deferred(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis_url = os.getenv("VISIONBOT_QA_REDIS_URL")
    if not redis_url:
        pytest.skip("Requires VISIONBOT_QA_REDIS_URL")

    now = 100.0
    monkeypatch.setattr("app.bot.client.time", SimpleNamespace(monotonic=lambda: now))
    plan = GuildTreeSchema(guild_id=100, guild_name="Server")
    old_job = ReconcileJobSchema(job_id=uuid4().hex, guild_id=100, actor_id=200, plan=plan)
    new_job = old_job.model_copy(update={"job_id": uuid4().hex})
    stream = f"visionbot:qa:{old_job.job_id}"
    group = "visionbot_workers"
    process = AsyncMock(
        side_effect=[CreationRecoveryPendingError("Waiting for Audit Log"), None, None]
    )

    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        bot = VisionBotClient(redis_client=redis, stream_name=stream, recovery_defer_seconds=5.0)
        monkeypatch.setattr(bot, "process_reconcile_job", process)
        async with bot:
            try:
                await bot._ensure_consumer_group()
                old_message = await redis.xadd(stream, {"payload": old_job.model_dump_json()})

                with pytest.raises(CreationRecoveryPendingError):
                    await bot.consume_stream_once(block_ms=10)

                await redis.xadd(stream, {"payload": new_job.model_dump_json()})
                assert await bot.consume_stream_once(block_ms=10) == 1
                pending = await redis.xpending(stream, group)
                assert (pending["pending"], pending["min"], pending["max"]) == (
                    1,
                    old_message,
                    old_message,
                )
                assert await bot.consume_stream_once(block_ms=10) == 0
                assert [call.args[0] for call in process.await_args_list] == [old_job, new_job]

                now += 5.0
                assert await bot.consume_stream_once(block_ms=10) == 1
                assert (await redis.xpending(stream, group))["pending"] == 0
                assert [call.args[0] for call in process.await_args_list] == [
                    old_job,
                    new_job,
                    old_job,
                ]
            finally:
                await redis.delete(stream)


@pytest.mark.parametrize(
    "recovery_source",
    [
        "audit",
        "live_diff",
        "delayed_visibility",
        "unavailable_listing",
        "ambiguous_live_diff",
        "http_503",
        "foreign_audit",
        "missing_audit_author",
        "missing_bot_identity",
        "forbidden",
    ],
)
async def test_second_consumer_recovers_creation_before_checkpoint(
    migrated_database: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    recovery_source: str,
) -> None:
    redis_url = os.getenv("VISIONBOT_QA_REDIS_URL")
    if not redis_url:
        pytest.skip("Requires VISIONBOT_QA_REDIS_URL")

    guild = Mock(spec=discord.Guild, id=100, icon=None)
    guild.name = "Server"
    actor = Mock(
        spec=discord.Member, id=200, guild_permissions=discord.Permissions(manage_guild=True)
    )
    guild.fetch_member.return_value = actor
    bot_member = Mock(spec=discord.Member, id=201)
    guild.me = bot_member
    existing = Mock(spec=discord.TextChannel, id=299, category_id=None)
    existing.name = "qa"
    existing.type = discord.ChannelType.text
    channels = {existing.id: existing}
    entries: list[SimpleNamespace] = []
    audit_visible = recovery_source == "audit"
    channels_visible = True
    include_ambiguous_candidate = False
    ambiguous = Mock(spec=discord.TextChannel, id=301, category_id=None)
    ambiguous.name = "qa"
    ambiguous.type = discord.ChannelType.text
    guild.get_channel.side_effect = lambda channel_id: (
        ambiguous if channel_id == ambiguous.id else channels.get(channel_id)
    )

    async def fetch_channels() -> list[Mock]:
        if not channels_visible:
            if recovery_source == "unavailable_listing":
                raise discord.HTTPException(
                    SimpleNamespace(status=503, reason="Unavailable"), "Unavailable"
                )
            return []
        if recovery_source == "http_503" and not audit_visible and 300 in channels:
            return [existing, ambiguous]
        visible_channels = list(channels.values())
        if include_ambiguous_candidate:
            visible_channels.append(ambiguous)
        return visible_channels

    guild.fetch_channels.side_effect = fetch_channels

    async def create_channel(*, name: str, reason: str, **_: object) -> Mock:
        raw_intent = await redis.hget(intent_key, intent_field)
        assert raw_intent is not None
        assert json.loads(raw_intent) == {
            "baseline_known": True,
            "baseline_ids": [299],
            "name": "qa",
            "type": "text",
        }
        assert await redis.ttl(intent_key) == -1
        if recovery_source == "forbidden":
            raise discord.Forbidden(SimpleNamespace(status=403, reason="Forbidden"), "Forbidden")
        created = Mock(
            spec=discord.TextChannel, id=299 + len(channels), position=0, category_id=None
        )
        created.name = name
        created.type = discord.ChannelType.text
        created.topic = None
        created.nsfw = False
        created.slowmode_delay = 0
        created.overwrites = {}
        channels[created.id] = created
        entries.append(SimpleNamespace(target=created, reason=reason, user_id=bot_member.id))
        if recovery_source == "http_503":
            raise discord.HTTPException(
                SimpleNamespace(status=503, reason="Unavailable"), "Unavailable"
            )
        return created

    async def audit_logs(**_: object) -> AsyncIterator[SimpleNamespace]:
        if audit_visible:
            for entry in entries:
                yield entry
        elif entries and recovery_source in {"foreign_audit", "missing_audit_author"}:
            forged = SimpleNamespace(target=ambiguous, reason=entries[0].reason)
            if recovery_source == "foreign_audit":
                forged.user_id = actor.id
            yield forged

    guild.create_text_channel.side_effect = create_channel
    guild.audit_logs = audit_logs
    snapshot = GuildTreeSchema(
        guild_id=guild.id, guild_name=guild.name, channels=[ChannelSchema(id=250, name="qa")]
    )
    empty = GuildTreeSchema(guild_id=guild.id, guild_name=guild.name)
    job_id = uuid4().hex
    stream = f"visionbot:qa:{job_id}"
    job = ReconcileJobSchema(
        job_id=job_id,
        guild_id=guild.id,
        actor_id=actor.id,
        source="api_rollback",
        plan=build_rollback_plan(empty, snapshot),
    )
    checkpoint = f"{JOB_MAP_KEY_PREFIX}:{job_id}"
    intent_key = f"{JOB_INTENT_KEY_PREFIX}:{job_id}"
    intent_field = "channel:rb_ch_250"

    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        first = VisionBotClient(
            redis_client=redis,
            session_factory=migrated_database,
            stream_name=stream,
            consumer_name="first",
        )
        second = VisionBotClient(
            redis_client=redis,
            session_factory=migrated_database,
            stream_name=stream,
            consumer_name="second",
            claim_idle_ms=0,
        )
        monkeypatch.setattr(first, "get_guild", lambda _: guild)
        monkeypatch.setattr(second, "get_guild", lambda _: guild)
        monkeypatch.setattr(
            first, "_persist_resource_lineage", AsyncMock(side_effect=SQLAlchemyError("offline"))
        )
        async with first, second:
            try:
                await first._ensure_consumer_group()
                message_id = await redis.xadd(stream, {"payload": job.model_dump_json()})
                if recovery_source == "forbidden":
                    assert await first.consume_stream_once(block_ms=0) == 1
                    assert (await redis.xpending(stream, "visionbot_workers"))["pending"] == 0
                    assert not await redis.exists(intent_key, checkpoint)
                    assert set(channels) == {299}
                    failure_event = ReconcileEventSchema.model_validate_json(
                        await redis.get(latest_reconcile_event_key(job_id))
                    )
                    assert failure_event.terminal and failure_event.level == "error"
                    return
                expected_error = (
                    CreationRecoveryPendingError
                    if recovery_source == "http_503"
                    else SQLAlchemyError
                )
                with pytest.raises(expected_error) as error:
                    await first.consume_stream_once(block_ms=0)
                if recovery_source == "http_503":
                    assert isinstance(error.value.__cause__, discord.HTTPException)
                    assert error.value.__cause__.status == 503
                assert set(channels) == {299, 300}
                assert not await redis.exists(checkpoint)
                assert await redis.hexists(intent_key, intent_field)
                assert (await redis.xpending(stream, "visionbot_workers"))["pending"] == 1

                if recovery_source != "audit":
                    channels_visible = recovery_source not in {
                        "delayed_visibility",
                        "unavailable_listing",
                    }
                    include_ambiguous_candidate = recovery_source == "ambiguous_live_diff"
                    if recovery_source == "missing_bot_identity":
                        audit_visible = True
                        guild.me = None
                    with pytest.raises(CreationRecoveryPendingError):
                        await second.consume_stream_once(block_ms=0)
                    guild.create_text_channel.assert_awaited_once()
                    assert not await redis.exists(checkpoint)
                    assert await redis.hexists(intent_key, intent_field)
                    pending = await redis.xpending_range(
                        stream, "visionbot_workers", message_id, message_id, 1
                    )
                    assert len(pending) == 1 and pending[0]["consumer"] == "second"
                    pending_event = ReconcileEventSchema.model_validate_json(
                        await redis.get(latest_reconcile_event_key(job_id))
                    )
                    assert not pending_event.terminal
                    ambiguous.edit.assert_not_awaited()
                    channels_visible = True
                    include_ambiguous_candidate = False
                    audit_visible = True
                    guild.me = bot_member

                assert await second.consume_stream_once(block_ms=0) == 1
                assert (await redis.xpending(stream, "visionbot_workers"))["pending"] == 0
                assert not await redis.exists(intent_key)
                async with migrated_database() as session:
                    _, _, channel_map = await load_resource_mappings(session, guild_id=guild.id)
                    assert await load_resource_mappings(session, guild_id=101) == ({}, {}, {})
                assert set(channels) == {299, 300}
                guild.create_text_channel.assert_awaited_once()
                assert channel_map == {250: 300}
                assert await redis.hget(checkpoint, intent_field) == "300"
                final_event = ReconcileEventSchema.model_validate_json(
                    await redis.get(latest_reconcile_event_key(job_id))
                )
                assert final_event.terminal and final_event.level == "success"

                renamed = empty.model_copy(
                    update={"channels": [ChannelSchema(id=300, name="renamed after rollback")]}
                )
                replay = build_rollback_plan(renamed, snapshot, persisted_channel_map=channel_map)
                assert [(channel.id, channel.delete) for channel in replay.channels] == [
                    (300, False)
                ]
            finally:
                await redis.delete(
                    stream, checkpoint, intent_key, latest_reconcile_event_key(job_id)
                )
