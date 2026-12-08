"""VisionBOT AutoShardedBot client with Redis Streams worker and Pub/Sub telemetry."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Sequence
from typing import Any

import discord
from discord.ext import commands
from dotenv import load_dotenv
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError, ResponseError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.bot.core.rate_guard import RedisRateGuard
from app.bot.core.reconciler import GuildReconciler, RateGuardProtocol
from app.core.config import get_settings
from app.core.reconcile_events import (
    JOB_EVENT_TTL_SECONDS,
    latest_reconcile_event_key,
    reconcile_events_channel,
)
from app.db.models import AuditLog
from app.db.repository import ensure_guild
from app.db.session import close_db_and_redis, get_redis_client, get_session_factory
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import ReconcileEventSchema, ReconcileResultSchema

logger = logging.getLogger("visionbot.client")

DEFAULT_EXTENSIONS: tuple[str, ...] = (
    "app.bot.cogs.structure",
    "app.bot.cogs.admin",
    "app.bot.cogs.moderation",
    "app.bot.cogs.logs",
)

JOB_MAP_KEY_PREFIX = "visionbot:job_maps"
JOB_MAP_TTL_SECONDS = 86400


def guild_events_channel(guild_id: int) -> str:
    """Return Redis Pub/Sub channel name for all events of a guild."""
    return f"visionbot:guild_events:{guild_id}"


def configure_logging(level_name: str = "INFO") -> None:
    """Configure structured logging for the VisionBOT runtime."""
    level = getattr(logging, level_name.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    )


def parse_owner_ids(raw: str | None) -> set[int]:
    """Parse comma-separated owner Discord IDs from environment configuration."""
    if not raw:
        return set()
    owner_ids: set[int] = set()
    for token in raw.split(","):
        cleaned = token.strip()
        if cleaned.isdigit():
            owner_ids.add(int(cleaned))
    return owner_ids


class VisionBotClient(commands.AutoShardedBot):
    """Auto-sharded Discord bot executing declarative reconciliations via Redis Streams."""

    def __init__(
        self,
        *,
        rate_guard: RateGuardProtocol | None = None,
        initial_extensions: Sequence[str] = DEFAULT_EXTENSIONS,
        owner_ids: set[int] | None = None,
        redis_client: Redis | None = None,
        session_factory: async_sessionmaker[AsyncSession] | None = None,
        stream_name: str = "visionbot:reconcile_jobs",
        consumer_group: str = "visionbot_workers",
        consumer_name: str = "visionbot_worker_1",
    ) -> None:
        intents = discord.Intents.default()
        intents.guilds = True
        intents.members = True
        intents.message_content = True

        super().__init__(
            command_prefix=commands.when_mentioned,
            intents=intents,
            owner_ids=owner_ids or set(),
        )
        self.redis: Redis | None = redis_client
        self.session_factory: async_sessionmaker[AsyncSession] | None = session_factory
        self._stream_name = stream_name
        self._consumer_group = consumer_group
        self._consumer_name = consumer_name
        self._worker_task: asyncio.Task[None] | None = None

        resolved_rate_guard = rate_guard or (
            RedisRateGuard(redis_client) if redis_client is not None else None
        )
        self.reconciler = GuildReconciler(
            rate_guard=resolved_rate_guard,
            event_publisher=self.publish_reconcile_event,
        )
        self._initial_extensions: tuple[str, ...] = tuple(initial_extensions)

    async def setup_hook(self) -> None:
        """Load initial extensions, sync slash commands, and launch Redis Streams worker."""
        for extension in self._initial_extensions:
            try:
                await self.load_extension(extension)
                logger.info("Loaded extension: %s", extension)
            except commands.ExtensionError as exc:
                logger.error("Failed to load extension %s: %s", extension, exc)
                raise

        synced = await self.tree.sync()
        logger.info("Synchronized %d application commands.", len(synced))

        if self.redis is not None and self._worker_task is None:
            self._worker_task = asyncio.create_task(
                self._reconcile_worker_loop(),
                name="visionbot-redis-reconcile-worker",
            )

    async def close(self) -> None:
        """Gracefully stop background Redis worker before closing Discord gateway."""
        try:
            if self._worker_task is not None:
                worker, self._worker_task = self._worker_task, None
                worker.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await worker
        finally:
            await super().close()

    async def on_ready(self) -> None:
        """Log connection telemetry once the bot is ready."""
        user_label = f"{self.user} ({self.user.id})" if self.user else "unknown"
        logger.info(
            "VisionBOT ready as %s across %d guilds (%s shards).",
            user_label,
            len(self.guilds),
            self.shard_count,
        )

    async def publish_reconcile_event(self, event: ReconcileEventSchema) -> None:
        """Publish structured DAG reconciliation progress to Redis Pub/Sub channels."""
        if self.redis is None:
            return
        payload = event.model_dump_json()
        try:
            async with self.redis.pipeline(transaction=True) as pipeline:
                pipeline.set(
                    latest_reconcile_event_key(event.job_id), payload, ex=JOB_EVENT_TTL_SECONDS
                )
                pipeline.publish(reconcile_events_channel(event.job_id), payload)
                pipeline.publish(guild_events_channel(event.guild_id), payload)
                await pipeline.execute()
        except RedisError as exc:
            logger.error(
                "Failed to publish reconcile event for job %s: %s",
                event.job_id,
                exc,
                extra={"job_id": event.job_id, "guild_id": event.guild_id},
            )

    async def _load_job_resource_maps(
        self,
        job_id: str,
    ) -> tuple[dict[str, int], dict[str, int], dict[str, int]]:
        """Load persisted temp_id -> real_id checkpoints for safe job retries."""
        roles: dict[str, int] = {}
        categories: dict[str, int] = {}
        channels: dict[str, int] = {}
        if self.redis is None:
            return roles, categories, channels

        key = f"{JOB_MAP_KEY_PREFIX}:{job_id}"
        raw_map: dict[str, str] = await self.redis.hgetall(key)

        for field, value in raw_map.items():
            if ":" not in field or not str(value).isdigit():
                continue
            kind, temp_id = field.split(":", 1)
            real_id = int(value)
            if kind == "role":
                roles[temp_id] = real_id
            elif kind == "category":
                categories[temp_id] = real_id
            elif kind == "channel":
                channels[temp_id] = real_id
        return roles, categories, channels

    async def _save_resource_mapping(
        self,
        job_id: str,
        kind: str,
        temp_id: str,
        real_id: int,
    ) -> None:
        """Checkpoint a newly created temp_id -> real_id mapping in Redis immediately."""
        if self.redis is None:
            return
        key = f"{JOB_MAP_KEY_PREFIX}:{job_id}"
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.hset(key, f"{kind}:{temp_id}", str(real_id))
            pipe.expire(key, JOB_MAP_TTL_SECONDS)
            await pipe.execute()

    async def _persist_audit_log(
        self,
        *,
        guild: discord.Guild | None,
        guild_id: int,
        actor_id: int | None,
        job_id: str | None,
        action: str,
        status: str,
        summary: str,
        details: dict[str, Any],
    ) -> None:
        """Persist an audit log entry in PostgreSQL, ensuring the parent guild row exists."""
        if self.session_factory is None:
            return
        async with self.session_factory.begin() as session:
            await ensure_guild(
                session,
                guild_id=guild_id,
                name=guild.name if guild is not None else f"guild-{guild_id}",
                icon_hash=guild.icon.key if guild is not None and guild.icon is not None else None,
            )
            session.add(
                AuditLog(
                    guild_id=guild_id,
                    actor_id=actor_id,
                    job_id=job_id,
                    action=action,
                    status=status,
                    summary=summary,
                    details=details,
                )
            )

    async def process_reconcile_job(self, job: ReconcileJobSchema) -> ReconcileResultSchema:
        """Revalidate Zero-Trust permissions and execute a queued reconciliation job."""
        guild = self.get_guild(job.guild_id)
        if guild is None:
            message = f"Guild {job.guild_id} is not connected to this bot instance."
            result = ReconcileResultSchema(
                job_id=job.job_id,
                guild_id=job.guild_id,
                success=False,
                errors=[message],
            )
            await self._persist_audit_log(
                guild=None,
                guild_id=job.guild_id,
                actor_id=job.actor_id,
                job_id=job.job_id,
                action=job.source,
                status="failed",
                summary=message,
                details=result.model_dump(mode="json"),
            )
            await self._publish_job_completion(result, phase=0, message=message)
            return result

        try:
            actor = await guild.fetch_member(job.actor_id)
        except (discord.NotFound, discord.Forbidden):
            actor = None

        if actor is None or not (
            actor.guild_permissions.administrator or actor.guild_permissions.manage_guild
        ):
            message = (
                f"Zero-Trust denial: actor {job.actor_id} lacks Administrator or Manage Guild "
                f"permission in guild {job.guild_id}."
            )
            result = ReconcileResultSchema(
                job_id=job.job_id,
                guild_id=job.guild_id,
                success=False,
                errors=[message],
            )
            await self._persist_audit_log(
                guild=guild,
                guild_id=job.guild_id,
                actor_id=job.actor_id,
                job_id=job.job_id,
                action=job.source,
                status="denied",
                summary=message,
                details=result.model_dump(mode="json"),
            )
            await self._publish_job_completion(result, phase=0, message=message)
            return result

        role_map, category_map, channel_map = await self._load_job_resource_maps(job.job_id)

        async def _checkpoint(kind: str, temp_id: str, real_id: int) -> None:
            await self._save_resource_mapping(job.job_id, kind, temp_id, real_id)

        result = await self.reconciler.reconcile(
            guild=guild,
            plan=job.plan,
            actor=actor,
            job_id=job.job_id,
            initial_role_id_map=role_map,
            initial_category_id_map=category_map,
            initial_channel_id_map=channel_map,
            on_resource_mapped=_checkpoint,
        )

        await self._persist_audit_log(
            guild=guild,
            guild_id=job.guild_id,
            actor_id=job.actor_id,
            job_id=job.job_id,
            action=job.source,
            status="success" if result.success else "partial_failure",
            summary=(
                f"roles +{result.roles_created}/~{result.roles_updated}/-{result.roles_deleted}, "
                f"categories +{result.categories_created}/~{result.categories_updated}"
                f"/-{result.categories_deleted}, "
                f"channels +{result.channels_created}/~{result.channels_updated}"
                f"/-{result.channels_deleted}"
            ),
            details=result.model_dump(mode="json"),
        )
        await self._publish_job_completion(
            result,
            phase=6,
            message=(
                "Job completed and audit saved."
                if result.success
                else "Job finished with reconciliation errors."
            ),
        )
        return result

    async def _publish_job_completion(
        self, result: ReconcileResultSchema, *, phase: int, message: str
    ) -> None:
        await self.publish_reconcile_event(
            ReconcileEventSchema(
                job_id=result.job_id,
                guild_id=result.guild_id,
                phase=phase,
                level="success" if result.success else "error",
                message=message,
                terminal=True,
            )
        )

    async def _ensure_consumer_group(self) -> None:
        """Create the Redis Stream consumer group if it does not already exist."""
        if self.redis is None:
            return
        try:
            await self.redis.xgroup_create(
                name=self._stream_name,
                groupname=self._consumer_group,
                id="0",
                mkstream=True,
            )
        except ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise

    async def consume_stream_once(self, *, block_ms: int = 2000) -> int:
        """Read and process pending messages from the Redis Stream once; return count processed."""
        if self.redis is None:
            return 0

        entries = await self.redis.xreadgroup(
            groupname=self._consumer_group,
            consumername=self._consumer_name,
            streams={self._stream_name: "0"},
            count=1,
        )
        if not entries or not any(messages for _, messages in entries):
            entries = await self.redis.xreadgroup(
                groupname=self._consumer_group,
                consumername=self._consumer_name,
                streams={self._stream_name: ">"},
                count=1,
                block=block_ms or None,
            )
        if not entries:
            return 0

        processed = 0
        for _stream_name, messages in entries:
            for message_id, fields in messages:
                raw_payload = fields.get("payload")
                if not raw_payload:
                    logger.error("Stream message %s missing 'payload' field; acking.", message_id)
                    await self.redis.xack(self._stream_name, self._consumer_group, message_id)
                    continue

                try:
                    job = ReconcileJobSchema.model_validate_json(raw_payload)
                except ValidationError as exc:
                    logger.error(
                        "Invalid ReconcileJobSchema in stream message %s: %s",
                        message_id,
                        exc,
                    )
                    await self.redis.xack(self._stream_name, self._consumer_group, message_id)
                    continue

                await self.process_reconcile_job(job)
                await self.redis.xack(self._stream_name, self._consumer_group, message_id)
                processed += 1

        return processed

    async def _reconcile_worker_loop(self) -> None:
        """Background consumer loop listening to visionbot:reconcile_jobs."""
        await self.wait_until_ready()
        if self.redis is None:
            return

        logger.info(
            "Starting Redis Streams worker on stream='%s' group='%s' consumer='%s'.",
            self._stream_name,
            self._consumer_group,
            self._consumer_name,
        )

        while not self.is_closed():
            try:
                await self._ensure_consumer_group()
                await self.consume_stream_once(block_ms=2000)
            except asyncio.CancelledError:
                logger.info("Redis Streams worker cancelled; shutting down.")
                raise
            except (RedisError, SQLAlchemyError, discord.HTTPException) as exc:
                logger.error("Reconciliation worker error: %s; retrying in 2s.", exc)
                await asyncio.sleep(2)


async def run_bot() -> None:
    """Load configuration, connect DB/Redis, and start the VisionBOT client."""
    load_dotenv()
    settings = get_settings()
    configure_logging(settings.log_level)

    token = settings.discord_bot_token.strip()
    if not token or token == "replace_with_bot_token":
        raise RuntimeError(
            "DISCORD_BOT_TOKEN is missing or still set to placeholder value in environment."
        )

    try:
        bot = VisionBotClient(
            owner_ids=settings.parsed_owner_ids,
            redis_client=get_redis_client(settings),
            session_factory=get_session_factory(settings),
            stream_name=settings.redis_reconcile_stream,
            consumer_group=settings.redis_reconcile_group,
            consumer_name=settings.redis_reconcile_consumer,
        )
        async with bot:
            await bot.start(token)
    finally:
        await close_db_and_redis()


if __name__ == "__main__":
    asyncio.run(run_bot())
