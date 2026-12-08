import os
from unittest.mock import Mock
from uuid import uuid4

import discord
import pytest
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.bot.client import JOB_MAP_KEY_PREFIX, VisionBotClient, reconcile_events_channel
from app.bot.cogs.logs import LogsCog
from app.bot.cogs.moderation import ModerationCog
from app.bot.cogs.structure import StructureCog
from app.core.reconcile_events import latest_reconcile_event_key
from app.db.models import AuditLog, Guild, GuildSnapshot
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
        entries = (await session.scalars(select(AuditLog).where(AuditLog.job_id == job_id))).all()
        assert len(entries) == 2
        assert all(entry.status == "success" for entry in entries)
