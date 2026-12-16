"""VisionBOT AutoShardedBot client with Redis Streams worker and Pub/Sub telemetry."""

from __future__ import annotations

import asyncio
import contextlib
import inspect
import json
import logging
import time
from collections.abc import Sequence
from typing import Any

import discord
from discord.ext import commands
from dotenv import load_dotenv
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError, ResponseError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.bot.core.rate_guard import RedisRateGuard
from app.bot.core.reconciler import (
    CreationRecoveryPendingError,
    GuildReconciler,
    RateGuardProtocol,
)
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.core.reconcile_events import (
    JOB_EVENT_TTL_SECONDS,
    JOB_HISTORY_MAX_EVENTS,
    latest_reconcile_event_key,
    reconcile_events_channel,
    reconcile_events_history_key,
)
from app.db.models import AuditLog
from app.db.repository import ensure_guild, upsert_resource_mapping
from app.db.session import close_db_and_redis, get_redis_client, get_session_factory
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import ReconcileEventSchema, ReconcileResultSchema

logger = logging.getLogger("visionbot.client")

DEFAULT_EXTENSIONS: tuple[str, ...] = (
    "app.bot.cogs.structure",
    "app.bot.cogs.admin",
    "app.bot.cogs.moderation",
    "app.bot.cogs.antiraid",
    "app.bot.cogs.antinuke",
    "app.bot.cogs.logs",
)

JOB_MAP_KEY_PREFIX = "visionbot:job_maps"
JOB_INTENT_KEY_PREFIX = "visionbot:job_intents"
JOB_MAP_TTL_SECONDS = 86400
_ROLLBACK_TEMP_PREFIXES: dict[str, str] = {
    "role": "rb_role_",
    "category": "rb_cat_",
    "channel": "rb_ch_",
}


def _parse_rollback_source_id(kind: str, temp_id: str) -> int | None:
    """Extract the original Discord snowflake from a rollback temp_id if applicable."""
    prefix = _ROLLBACK_TEMP_PREFIXES.get(kind)
    if prefix is None or not temp_id.startswith(prefix):
        return None
    suffix = temp_id.removeprefix(prefix)
    return int(suffix) if suffix.isdigit() else None


def guild_events_channel(guild_id: int) -> str:
    """Return Redis Pub/Sub channel name for all events of a guild."""
    return f"visionbot:guild_events:{guild_id}"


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
        dlq_stream_name: str = "visionbot:reconcile_dlq",
        consumer_group: str = "visionbot_workers",
        consumer_name: str = "visionbot_worker_1",
        claim_idle_ms: int = 30_000,
        recovery_defer_seconds: float = 5.0,
        max_recovery_defer_seconds: float = 60.0,
        sync_commands_on_startup: bool = True,
        max_deliveries: int = 10,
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
        self._dlq_stream_name = dlq_stream_name
        self._consumer_group = consumer_group
        self._consumer_name = consumer_name
        self._claim_idle_ms = max(0, claim_idle_ms)
        self._recovery_defer_seconds = max(0.0, recovery_defer_seconds)
        self._max_recovery_defer_seconds = max(
            self._recovery_defer_seconds, max_recovery_defer_seconds
        )
        self._sync_commands_on_startup = sync_commands_on_startup
        self._max_deliveries = max(1, max_deliveries)
        self._deferred_until: dict[str, float] = {}
        self._next_recovery_delay: dict[str, float] = {}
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

        if self._sync_commands_on_startup:
            synced = await self.tree.sync()
            logger.info("Synchronized %d application commands.", len(synced))

        if self.redis is not None and self._worker_task is None:
            self._worker_task = asyncio.create_task(
                self._reconcile_worker_loop(),
                name="visionbot-redis-reconcile-worker",
            )
            self._worker_task.add_done_callback(self._on_worker_task_done)

    @staticmethod
    def _on_worker_task_done(task: asyncio.Task[None]) -> None:
        """Log unexpected termination of the background Redis Streams worker."""
        if task.cancelled():
            return
        exc = task.exception()
        if exc is not None:
            logger.critical("Redis Streams worker terminated unexpectedly: %s", exc, exc_info=exc)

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
                history_key = reconcile_events_history_key(event.job_id)
                pipeline.rpush(history_key, payload)
                pipeline.ltrim(history_key, -JOB_HISTORY_MAX_EVENTS, -1)
                pipeline.expire(history_key, JOB_EVENT_TTL_SECONDS)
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

    async def _load_job_creation_intents(
        self,
        job_id: str,
    ) -> dict[tuple[str, str], dict[str, Any]]:
        """Load pending WAL creation intents for a job from Redis."""
        if self.redis is None:
            return {}
        key = f"{JOB_INTENT_KEY_PREFIX}:{job_id}"
        raw_map: dict[str, str] = await self.redis.hgetall(key)
        intents: dict[tuple[str, str], dict[str, Any]] = {}
        for field, value in raw_map.items():
            if ":" not in field:
                continue
            kind, temp_id = field.split(":", 1)
            try:
                parsed = json.loads(value)
            except (TypeError, ValueError):
                continue
            if isinstance(parsed, dict):
                intents[(kind, temp_id)] = parsed
        return intents

    async def _save_job_creation_intent(
        self,
        job_id: str,
        kind: str,
        temp_id: str,
        intent: dict[str, Any],
    ) -> None:
        """Persist a durable WAL creation intent in Redis until resolved or aborted."""
        if self.redis is None:
            return
        key = f"{JOB_INTENT_KEY_PREFIX}:{job_id}"
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.hset(key, f"{kind}:{temp_id}", json.dumps(intent))
            pipe.persist(key)
            await pipe.execute()

    async def _clear_job_creation_intent(
        self,
        job_id: str,
        kind: str,
        temp_id: str,
    ) -> None:
        """Remove a WAL creation intent once checkpointed or definitively rejected."""
        if self.redis is None:
            return
        key = f"{JOB_INTENT_KEY_PREFIX}:{job_id}"
        await self.redis.hdel(key, f"{kind}:{temp_id}")

    async def _persist_resource_lineage(
        self,
        guild: discord.Guild | None,
        *,
        guild_id: int,
        kind: str,
        temp_id: str,
        real_id: int,
    ) -> None:
        """Persist rollback source_id -> real_id lineage in PostgreSQL when applicable."""
        if self.session_factory is None:
            return
        source_id = _parse_rollback_source_id(kind, temp_id)
        if source_id is None:
            return
        async with self.session_factory.begin() as session:
            await ensure_guild(
                session,
                guild_id=guild_id,
                name=guild.name if guild is not None else f"guild-{guild_id}",
                icon_hash=guild.icon.key if guild is not None and guild.icon is not None else None,
            )
            await upsert_resource_mapping(
                session,
                guild_id=guild_id,
                resource_kind=kind,
                source_id=source_id,
                current_id=real_id,
            )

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
        """Persist an audit log entry in PostgreSQL, deduplicating retries by job_id."""
        if self.session_factory is None:
            return
        async with self.session_factory.begin() as session:
            await ensure_guild(
                session,
                guild_id=guild_id,
                name=guild.name if guild is not None else f"guild-{guild_id}",
                icon_hash=guild.icon.key if guild is not None and guild.icon is not None else None,
            )
            if job_id is not None:
                existing_stmt = select(AuditLog).where(
                    AuditLog.guild_id == guild_id,
                    AuditLog.job_id == job_id,
                    AuditLog.action == action,
                )
                existing_log = (await session.execute(existing_stmt)).scalar_one_or_none()
                if existing_log is not None:
                    existing_log.status = status
                    existing_log.summary = summary
                    existing_log.details = details
                    return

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
        pending_intents = await self._load_job_creation_intents(job.job_id)

        async def _checkpoint(kind: str, temp_id: str, real_id: int) -> None:
            if job.source == "api_rollback":
                await self._persist_resource_lineage(
                    guild,
                    guild_id=job.guild_id,
                    kind=kind,
                    temp_id=temp_id,
                    real_id=real_id,
                )
            await self._save_resource_mapping(job.job_id, kind, temp_id, real_id)
            await self._clear_job_creation_intent(job.job_id, kind, temp_id)

        async def _record_intent(kind: str, temp_id: str, intent: dict[str, Any]) -> None:
            await self._save_job_creation_intent(job.job_id, kind, temp_id, intent)

        async def _clear_intent(kind: str, temp_id: str) -> None:
            await self._clear_job_creation_intent(job.job_id, kind, temp_id)

        result = await self.reconciler.reconcile(
            guild=guild,
            plan=job.plan,
            actor=actor,
            job_id=job.job_id,
            initial_role_id_map=role_map,
            initial_category_id_map=category_map,
            initial_channel_id_map=channel_map,
            on_resource_mapped=_checkpoint,
            pending_creation_intents=pending_intents,
            on_creation_intent=_record_intent,
            on_creation_aborted=_clear_intent,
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

    def _defer_message(self, message_id: str) -> float:
        """Record exponential backoff deadline for an unverified pending message."""
        delay = self._next_recovery_delay.get(message_id, self._recovery_defer_seconds)
        self._next_recovery_delay[message_id] = min(self._max_recovery_defer_seconds, 2 * delay)
        self._deferred_until[message_id] = time.monotonic() + delay
        return delay

    def _clear_deferred_message(self, message_id: str) -> None:
        """Clear local retry backoff metadata once a message is acknowledged."""
        self._deferred_until.pop(message_id, None)
        self._next_recovery_delay.pop(message_id, None)

    async def _select_pending_message(
        self,
        now: float,
    ) -> tuple[
        tuple[str, dict[str, Any]] | None,
        tuple[float, str, dict[str, Any]] | None,
    ]:
        """Scan own pending messages, skipping deferred ones without blocking the queue."""
        if self.redis is None:
            return None, None

        batch_size = 10
        cursor = "0"
        seen_ids: set[str] = set()
        earliest_deferred: tuple[float, str, dict[str, Any]] | None = None

        while True:
            entries = await self.redis.xreadgroup(
                groupname=self._consumer_group,
                consumername=self._consumer_name,
                streams={self._stream_name: cursor},
                count=batch_size,
            )
            if not entries:
                break

            batch_messages: list[tuple[str, dict[str, Any]]] = []
            for _stream_name, messages in entries:
                batch_messages.extend(messages)
            if not batch_messages:
                break

            progressed = False
            for message_id, fields in batch_messages:
                if message_id in seen_ids:
                    continue
                seen_ids.add(message_id)
                progressed = True
                cursor = message_id

                defer_until = self._deferred_until.get(message_id, 0.0)
                if defer_until <= now:
                    return (message_id, fields), earliest_deferred
                if earliest_deferred is None or defer_until < earliest_deferred[0]:
                    earliest_deferred = (defer_until, message_id, fields)

            if not progressed or len(batch_messages) < batch_size:
                break

        return None, earliest_deferred

    async def _claim_abandoned_message(
        self,
        now: float,
    ) -> tuple[str, dict[str, Any]] | None:
        """Claim an idle pending message from another consumer, skipping locally deferred IDs."""
        if self.redis is None:
            return None
        xautoclaim_fn = getattr(self.redis, "xautoclaim", None)
        if not callable(xautoclaim_fn):
            return None

        batch_size = 10
        claim_cursor = "0-0"
        seen_cursors: set[str] = set()

        while True:
            try:
                claimed = await xautoclaim_fn(
                    name=self._stream_name,
                    groupname=self._consumer_group,
                    consumername=self._consumer_name,
                    min_idle_time=self._claim_idle_ms,
                    start_id=claim_cursor,
                    count=batch_size,
                )
            except ResponseError as exc:
                logger.debug("xautoclaim skipped: %s", exc)
                return None

            if not isinstance(claimed, (list, tuple)) or len(claimed) < 2:
                return None

            next_cursor = str(claimed[0])
            claimed_messages = claimed[1] or []
            for message_id, fields in claimed_messages:
                if self._deferred_until.get(message_id, 0.0) <= now:
                    return (message_id, fields)

            if not next_cursor or next_cursor == "0-0" or next_cursor in seen_cursors:
                return None
            seen_cursors.add(next_cursor)
            claim_cursor = next_cursor

    async def _check_and_handle_poison_message(
        self,
        message_id: str,
        fields: dict[str, Any],
        job: ReconcileJobSchema,
    ) -> bool:
        """Move repeated unrecoverable deliveries to DLQ to prevent stalling workers."""
        if self.redis is None:
            return False
        xpending_range_fn = getattr(self.redis, "xpending_range", None)
        if not callable(xpending_range_fn):
            return False
        try:
            pending_call = xpending_range_fn(
                name=self._stream_name,
                groupname=self._consumer_group,
                min=message_id,
                max=message_id,
                count=1,
            )
            if not inspect.isawaitable(pending_call):
                return False
            pending = await pending_call
        except RedisError:
            return False

        if not isinstance(pending, list) or not pending or not isinstance(pending[0], dict):
            return False
        times_delivered = pending[0].get("times_delivered", 0)
        if not isinstance(times_delivered, int) or times_delivered <= self._max_deliveries:
            return False

        has_pending_intents = bool(await self._load_job_creation_intents(job.job_id))
        if has_pending_intents and times_delivered <= self._max_deliveries * 2:
            return False

        reason = (
            f"Job exceeded maximum delivery attempts ({times_delivered}) "
            f"and was moved to DLQ '{self._dlq_stream_name}'."
        )
        logger.error("Moving poison message %s (job %s) to DLQ: %s", message_id, job.job_id, reason)
        xadd_fn = getattr(self.redis, "xadd", None)
        if callable(xadd_fn):
            dlq_call = xadd_fn(
                self._dlq_stream_name,
                {
                    "original_message_id": message_id,
                    "job_id": job.job_id,
                    "guild_id": str(job.guild_id),
                    "times_delivered": str(times_delivered),
                    "payload": fields.get("payload", ""),
                },
            )
            if inspect.isawaitable(dlq_call):
                await dlq_call

        result = ReconcileResultSchema(
            job_id=job.job_id,
            guild_id=job.guild_id,
            success=False,
            errors=[reason],
        )
        await self._persist_audit_log(
            guild=self.get_guild(job.guild_id),
            guild_id=job.guild_id,
            actor_id=job.actor_id,
            job_id=job.job_id,
            action=job.source,
            status="dlq",
            summary=reason,
            details=result.model_dump(mode="json"),
        )
        await self._publish_job_completion(result, phase=0, message=reason)
        await self.redis.xack(self._stream_name, self._consumer_group, message_id)
        self._clear_deferred_message(message_id)
        return True

    async def consume_stream_once(self, *, block_ms: int = 2000) -> int:
        """Read and process one eligible message without letting deferred jobs block new work."""
        if self.redis is None:
            return 0

        now = time.monotonic()
        selected, earliest_deferred = await self._select_pending_message(now)

        if selected is None:
            selected = await self._claim_abandoned_message(now)

        if selected is None:
            read_block_ms: int | None
            if block_ms > 0 and earliest_deferred is not None:
                remaining_ms = max(1, int((earliest_deferred[0] - time.monotonic()) * 1000))
                read_block_ms = min(block_ms, remaining_ms)
            else:
                read_block_ms = block_ms or None

            entries = await self.redis.xreadgroup(
                groupname=self._consumer_group,
                consumername=self._consumer_name,
                streams={self._stream_name: ">"},
                count=1,
                block=read_block_ms,
            )
            if entries:
                for _stream_name, messages in entries:
                    if messages:
                        selected = messages[0]
                        break

        if selected is None:
            if block_ms == 0 and earliest_deferred is not None:
                selected = (earliest_deferred[1], earliest_deferred[2])
            else:
                return 0

        message_id, fields = selected
        raw_payload = fields.get("payload")
        if not raw_payload:
            logger.error("Stream message %s missing 'payload' field; acking.", message_id)
            await self.redis.xack(self._stream_name, self._consumer_group, message_id)
            self._clear_deferred_message(message_id)
            return 0

        try:
            job = ReconcileJobSchema.model_validate_json(raw_payload)
        except ValidationError as exc:
            logger.error(
                "Invalid ReconcileJobSchema in stream message %s: %s",
                message_id,
                exc,
            )
            await self.redis.xack(self._stream_name, self._consumer_group, message_id)
            self._clear_deferred_message(message_id)
            return 0

        if await self._check_and_handle_poison_message(message_id, fields, job):
            return 0

        try:
            await self.process_reconcile_job(job)
        except CreationRecoveryPendingError:
            delay = self._defer_message(message_id)
            logger.warning(
                "Deferred pending message %s (job %s) for %.1fs while awaiting Audit Log.",
                message_id,
                job.job_id,
                delay,
            )
            raise

        await self.redis.xack(self._stream_name, self._consumer_group, message_id)
        self._clear_deferred_message(message_id)
        return 1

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

        group_ready = False
        while not self.is_closed():
            try:
                if not group_ready:
                    await self._ensure_consumer_group()
                    group_ready = True
                await self.consume_stream_once(block_ms=2000)
            except asyncio.CancelledError:
                logger.info("Redis Streams worker cancelled; shutting down.")
                raise
            except CreationRecoveryPendingError as exc:
                logger.warning("Reconciliation creation recovery deferred: %s", exc)
                await asyncio.sleep(0.05)
            except ResponseError as exc:
                if "NOGROUP" in str(exc):
                    group_ready = False
                    logger.warning(
                        "Redis consumer group missing; recreating '%s'.",
                        self._consumer_group,
                    )
                else:
                    logger.error("Redis stream response error: %s; retrying in 2s.", exc)
                await asyncio.sleep(2)
            except (RedisError, SQLAlchemyError, discord.HTTPException) as exc:
                logger.error("Reconciliation worker error: %s; retrying in 2s.", exc)
                await asyncio.sleep(2)
            except Exception:
                logger.exception("Unexpected reconciliation worker error; recovering in 2s.")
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
            dlq_stream_name=settings.redis_reconcile_dlq_stream,
            consumer_group=settings.redis_reconcile_group,
            consumer_name=settings.redis_reconcile_consumer,
            sync_commands_on_startup=settings.discord_sync_commands_on_startup,
            max_deliveries=settings.redis_reconcile_max_deliveries,
        )
        async with bot:
            await bot.start(token)
    finally:
        await close_db_and_redis()


if __name__ == "__main__":
    asyncio.run(run_bot())
