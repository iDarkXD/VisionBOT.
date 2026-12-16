"""Authenticated WebSocket route streaming live DAG reconciliation logs from Redis Pub/Sub."""

from __future__ import annotations

import asyncio
import contextlib
import inspect
import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Path, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.asyncio.client import PubSub
from redis.exceptions import RedisError

from app.api.deps import job_guild_key
from app.api.discord_rest import DiscordAPIError, DiscordRestClient
from app.api.security import decode_access_session
from app.core.config import Settings, get_settings
from app.core.reconcile_events import (
    latest_reconcile_event_key,
    reconcile_events_channel,
    reconcile_events_history_key,
)
from app.db.session import get_redis_client
from app.schemas.structure import ReconcileEventSchema

logger = logging.getLogger("visionbot.api.ws")

router = APIRouter(tags=["websocket"])

WS_CLOSE_UNAUTHORIZED = 4401
WS_CLOSE_FORBIDDEN = 4403
WS_CLOSE_REDIS_ERROR = 1011
WS_SUBPROTOCOL = "visionbot"


def _extract_ws_token(websocket: WebSocket) -> str | None:
    """Read the JWT from Authorization or the browser's subprotocol offer."""
    auth_header = websocket.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    subprotocols = websocket.scope.get("subprotocols", [])
    if WS_SUBPROTOCOL in subprotocols:
        for protocol in subprotocols:
            if protocol.startswith("bearer."):
                return protocol.removeprefix("bearer.")
    return None


async def _watch_client_disconnect(websocket: WebSocket) -> None:
    """Wait until the WebSocket client disconnects."""
    try:
        while True:
            if (await websocket.receive())["type"] == "websocket.disconnect":
                return
    except WebSocketDisconnect:
        return


def _parse_job_event(raw: object, guild_id: int, job_id: str) -> ReconcileEventSchema | None:
    if not isinstance(raw, (str, bytes)):
        return None
    try:
        event = ReconcileEventSchema.model_validate_json(raw)
    except ValidationError:
        logger.warning("Dropped malformed event on guild %s job %s.", guild_id, job_id)
        return None
    if event.guild_id != guild_id or event.job_id != job_id:
        logger.warning("Blocked mismatched event on guild %s job %s.", guild_id, job_id)
        return None
    return event


def _event_signature(event: ReconcileEventSchema) -> tuple[str, int, str, str, bool]:
    """Return a deterministic signature for deduplicating replayed and live events."""
    return (
        event.timestamp.isoformat(),
        event.phase,
        event.level,
        event.message,
        event.terminal,
    )


async def _load_history_events(
    redis: Redis,
    guild_id: int,
    job_id: str,
) -> list[ReconcileEventSchema]:
    """Load recent chronological events for a job from Redis if supported."""
    lrange_fn = getattr(redis, "lrange", None)
    if not callable(lrange_fn):
        return []
    call = lrange_fn(reconcile_events_history_key(job_id), 0, -1)
    if not inspect.isawaitable(call):
        return []
    raw_items = await call
    if not isinstance(raw_items, list):
        return []
    events: list[ReconcileEventSchema] = []
    for raw in raw_items:
        parsed = _parse_job_event(raw, guild_id, job_id)
        if parsed is not None:
            events.append(parsed)
    return events


async def _forward_pubsub_events(
    *,
    websocket: WebSocket,
    pubsub: PubSub,
    guild_id: int,
    job_id: str,
    initial_events: list[ReconcileEventSchema],
) -> None:
    """Read events from Redis Pub/Sub, validate against guild_id, and stream to client."""
    seen: set[tuple[str, int, str, str, bool]] = set()
    for event in initial_events:
        sig = _event_signature(event)
        if sig in seen:
            continue
        seen.add(sig)
        await websocket.send_text(event.model_dump_json())
        if event.terminal:
            with contextlib.suppress(RuntimeError, WebSocketDisconnect):
                await websocket.close(code=1000, reason="Job completed")
            return

    while True:
        message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
        if message is None:
            await asyncio.sleep(0.05)
            continue

        event = _parse_job_event(message.get("data"), guild_id, job_id)
        if event is None:
            continue
        sig = _event_signature(event)
        if sig in seen:
            continue
        seen.add(sig)
        await websocket.send_text(event.model_dump_json())
        if event.terminal:
            with contextlib.suppress(RuntimeError, WebSocketDisconnect):
                await websocket.close(code=1000, reason="Job completed")
            return


@router.websocket("/ws/guilds/{guild_id}/jobs/{job_id}")
async def stream_reconcile_job(
    websocket: WebSocket,
    guild_id: Annotated[int, Path(gt=0)],
    job_id: Annotated[str, Path(pattern=r"^[a-f0-9]{32}$")],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    """Authenticate JWT + Zero-Trust guild permissions and stream DAG progress events."""
    origin = websocket.headers.get("origin")
    if origin is not None and origin not in settings.parsed_cors_origins:
        await websocket.close(code=WS_CLOSE_FORBIDDEN, reason="Origin is not permitted.")
        return
    token = _extract_ws_token(websocket)
    if token is None:
        await websocket.close(code=WS_CLOSE_UNAUTHORIZED, reason="Missing authentication token.")
        return

    try:
        user, expires_at = decode_access_session(token, settings=settings)
    except ValueError:
        await websocket.close(code=WS_CLOSE_UNAUTHORIZED, reason="Invalid or expired token.")
        return

    discord_client: DiscordRestClient = websocket.app.state.discord_client
    try:
        context = await discord_client.fetch_actor_guild_context(guild_id, user.user_id)
    except DiscordAPIError:
        await websocket.close(code=WS_CLOSE_FORBIDDEN, reason="Unable to verify guild access.")
        return

    if not context.actor_can_manage_guild:
        await websocket.close(
            code=WS_CLOSE_FORBIDDEN,
            reason="Requires Administrator or Manage Guild permission.",
        )
        return

    redis: Redis = getattr(websocket.app.state, "redis", None) or get_redis_client(settings)
    try:
        job_guild = await redis.get(job_guild_key(job_id))
    except RedisError:
        await websocket.close(code=WS_CLOSE_REDIS_ERROR, reason="Event stream unavailable.")
        return
    if job_guild != str(guild_id):
        await websocket.close(
            code=WS_CLOSE_FORBIDDEN, reason="Job is not available for this guild."
        )
        return

    protocol = WS_SUBPROTOCOL if WS_SUBPROTOCOL in websocket.scope.get("subprotocols", []) else None
    channel = reconcile_events_channel(job_id)
    pubsub = redis.pubsub()
    tasks: set[asyncio.Task[None]] = set()

    try:
        await pubsub.subscribe(channel)
        latest = _parse_job_event(
            await redis.get(latest_reconcile_event_key(job_id)), guild_id, job_id
        )
        if latest is not None and latest.terminal:
            initial_events = [latest]
        else:
            history = await _load_history_events(redis, guild_id, job_id)
            initial_events = history if history else ([latest] if latest is not None else [])
        await websocket.accept(subprotocol=protocol)
        remaining = max(0, expires_at - datetime.now(UTC).timestamp())
        async with asyncio.timeout(remaining):
            tasks = {
                asyncio.create_task(
                    _forward_pubsub_events(
                        websocket=websocket,
                        pubsub=pubsub,
                        guild_id=guild_id,
                        job_id=job_id,
                        initial_events=initial_events,
                    )
                ),
                asyncio.create_task(_watch_client_disconnect(websocket)),
            }
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
    except TimeoutError:
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            await websocket.close(code=WS_CLOSE_UNAUTHORIZED, reason="Authentication expired.")
    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected for job %s (guild %s).", job_id, guild_id)
    except RedisError as exc:
        logger.error("Redis Pub/Sub error on WebSocket for job %s: %s", job_id, exc)
        with contextlib.suppress(RuntimeError):
            await websocket.close(code=WS_CLOSE_REDIS_ERROR, reason="Event stream unavailable.")
    finally:
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        with contextlib.suppress(RedisError):
            await pubsub.unsubscribe(channel)
        with contextlib.suppress(RedisError):
            await pubsub.aclose()
