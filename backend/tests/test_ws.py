import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, Mock, call
from uuid import uuid4

import discord
import jwt
import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import job_guild_key
from app.api.discord_rest import ActorGuildContext
from app.api.security import JWT_ISSUER
from app.bot.client import VisionBotClient
from app.core.config import Settings, get_settings
from app.core.reconcile_events import latest_reconcile_event_key
from app.db.session import get_db_session
from app.schemas.structure import ReconcileEventSchema

JOB_ID = "01" * 16


@asynccontextmanager
async def open_ws(
    app: FastAPI,
    *,
    headers: dict[str, str],
    subprotocols: list[str] | None = None,
    query: bytes = b"",
    job_id: str = JOB_ID,
) -> AsyncIterator[asyncio.Queue[dict[str, Any]]]:
    path = f"/ws/guilds/100/jobs/{job_id}"
    incoming: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    outgoing: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    incoming.put_nowait({"type": "websocket.connect"})
    task = asyncio.create_task(
        app(
            {
                "type": "websocket",
                "path": path,
                "raw_path": path.encode(),
                "root_path": "",
                "scheme": "ws",
                "query_string": query,
                "headers": [
                    (key.lower().encode(), value.encode()) for key, value in headers.items()
                ],
                "subprotocols": subprotocols or [],
                "client": ("test", 50000),
                "server": ("test", 80),
                "http_version": "1.1",
                "asgi": {"version": "3.0", "spec_version": "2.5"},
            },
            incoming.get,
            outgoing.put,
        )
    )
    try:
        yield outgoing
    finally:
        incoming.put_nowait({"type": "websocket.disconnect", "code": 1000})
        await asyncio.wait_for(task, timeout=3)


@pytest.fixture
def redis(api_app: FastAPI) -> Mock:
    redis = Mock(spec=Redis)
    redis.get = AsyncMock(return_value="100")
    api_app.state.redis = redis
    return redis


@pytest.mark.parametrize(
    ("access", "code"),
    [
        ("missing", 4401),
        ("invalid", 4401),
        ("query", 4401),
        ("origin", 4403),
        ("permission", 4403),
        ("foreign_job", 4403),
        ("missing_job", 4403),
        ("redis_failure", 1011),
    ],
)
async def test_ws_denies_unauthorized_connections_before_subscribing(
    api_app: FastAPI,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    redis: Mock,
    access: str,
    code: int,
) -> None:
    fetch = api_app.state.discord_client.fetch_actor_guild_context
    fetch.return_value = actor_context
    headers = dict(auth_headers)
    query = b""
    if access == "missing":
        headers = {}
    elif access == "invalid":
        headers = {"Authorization": "Bearer invalid"}
    elif access == "query":
        query = f"token={headers.pop('Authorization').split()[1]}".encode()
    elif access == "origin":
        headers["Origin"] = "https://wrong-origin.example"
    elif access == "permission":
        fetch.return_value = replace(actor_context, actor_permissions=0)
    elif access == "foreign_job":
        redis.get.return_value = "101"
    elif access == "missing_job":
        redis.get.return_value = None
    else:
        redis.get.side_effect = RedisConnectionError("offline")

    async with open_ws(api_app, headers=headers, query=query) as output:
        response = await asyncio.wait_for(output.get(), timeout=2)

    assert response["type"] == "websocket.close"
    assert response["code"] == code
    redis.pubsub.assert_not_called()


async def test_ws_filters_mismatched_events_and_cleans_up(
    api_app: FastAPI,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    redis: Mock,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    redis.get.side_effect = ["100", None]
    pubsub = Mock(subscribe=AsyncMock(), unsubscribe=AsyncMock(), aclose=AsyncMock())
    redis.pubsub.return_value = pubsub
    messages: asyncio.Queue[dict[str, str]] = asyncio.Queue()

    async def next_message(**_: Any) -> dict[str, str]:
        return await messages.get()

    pubsub.get_message = AsyncMock(side_effect=next_message)
    event = ReconcileEventSchema(job_id=JOB_ID, guild_id=100, phase=1, level="info", message="OK")
    for payload in (
        "invalid",
        event.model_copy(update={"guild_id": 101}).model_dump_json(),
        event.model_copy(update={"job_id": "another-job"}).model_dump_json(),
        event.model_dump_json(),
    ):
        messages.put_nowait({"data": payload})

    token = auth_headers["Authorization"].split()[1]
    async with open_ws(
        api_app,
        headers={"Origin": "http://localhost:3000"},
        subprotocols=["visionbot", f"bearer.{token}"],
    ) as output:
        accepted = await asyncio.wait_for(output.get(), timeout=2)
        message = await asyncio.wait_for(output.get(), timeout=2)

    assert accepted["subprotocol"] == "visionbot"
    assert ReconcileEventSchema.model_validate_json(message["text"]) == event
    assert redis.get.await_args_list == [
        call(job_guild_key(JOB_ID)),
        call(latest_reconcile_event_key(JOB_ID)),
    ]
    pubsub.subscribe.assert_awaited_once_with(f"visionbot:reconcile_events:{JOB_ID}")
    pubsub.unsubscribe.assert_awaited_once()
    pubsub.aclose.assert_awaited_once()


async def test_ws_closes_at_token_expiration(
    api_app: FastAPI,
    api_settings: Settings,
    actor_context: ActorGuildContext,
    redis: Mock,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    redis.get.side_effect = ["100", None]
    pubsub = redis.pubsub.return_value
    pubsub.subscribe = AsyncMock()
    pubsub.unsubscribe = AsyncMock()
    pubsub.aclose = AsyncMock()
    wait_forever = asyncio.Event()

    async def block(**_: Any) -> None:
        await wait_forever.wait()

    pubsub.get_message = AsyncMock(side_effect=block)
    now = int(datetime.now(UTC).timestamp())
    token = jwt.encode(
        {"iat": now, "exp": now + 2, "iss": JWT_ISSUER, "sub": "200", "username": "qa"},
        api_settings.jwt_secret_key,
        algorithm="HS256",
    )

    async with open_ws(api_app, headers={"Authorization": f"Bearer {token}"}) as output:
        assert (await asyncio.wait_for(output.get(), timeout=2))["type"] == "websocket.accept"
        assert (await asyncio.wait_for(output.get(), timeout=3))["code"] == 4401

    pubsub.aclose.assert_awaited_once()


async def test_deploy_streams_worker_progress_through_real_redis(
    api_app: FastAPI,
    api_client: AsyncClient,
    api_settings: Settings,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    migrated_database: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis_url = os.getenv("VISIONBOT_QA_REDIS_URL")
    if not redis_url:
        pytest.skip("Requires VISIONBOT_QA_REDIS_URL")

    stream = f"visionbot:qa:{uuid4().hex}"
    settings = api_settings.model_copy(update={"redis_reconcile_stream": stream})
    api_app.dependency_overrides[get_settings] = lambda: settings

    async def test_session() -> AsyncIterator[AsyncSession]:
        async with migrated_database() as session:
            yield session

    api_app.dependency_overrides[get_db_session] = test_session
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    guild = Mock(spec=discord.Guild, id=100, icon=None)
    guild.name = "Server"
    guild.fetch_member.return_value.guild_permissions = discord.Permissions(manage_guild=True)

    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        api_app.state.redis = redis
        bot = VisionBotClient(
            redis_client=redis, session_factory=migrated_database, stream_name=stream
        )
        monkeypatch.setattr(bot, "get_guild", lambda _: guild)
        job_id = None
        try:
            response = await api_client.post(
                "/guilds/100/deploy",
                json={"plan": actor_context.live_tree.model_dump(mode="json")},
                headers=auth_headers,
            )
            assert response.status_code == 202
            job_id = response.json()["job_id"]
            async with bot, open_ws(api_app, headers=auth_headers, job_id=job_id) as output:
                assert (await asyncio.wait_for(output.get(), timeout=2))[
                    "type"
                ] == "websocket.accept"
                await bot._ensure_consumer_group()
                assert await bot.consume_stream_once(block_ms=0) == 1
                async with asyncio.timeout(3):
                    while True:
                        message = await output.get()
                        event = ReconcileEventSchema.model_validate_json(message["text"])
                        assert event.job_id == job_id
                        assert event.guild_id == 100
                        if event.terminal:
                            break
                assert event.level == "success"
                assert event.phase == 6
                assert (await redis.xpending(stream, "visionbot_workers"))["pending"] == 0
            async with open_ws(api_app, headers=auth_headers, job_id=job_id) as output:
                assert (await asyncio.wait_for(output.get(), timeout=2))[
                    "type"
                ] == "websocket.accept"
                replay = await asyncio.wait_for(output.get(), timeout=2)
                assert ReconcileEventSchema.model_validate_json(replay["text"]) == event
        finally:
            await redis.delete(stream)
            if job_id is not None:
                await redis.delete(job_guild_key(job_id), latest_reconcile_event_key(job_id))


async def test_ws_replays_history_and_closes_on_terminal_event(
    api_app: FastAPI,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    redis: Mock,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    ev1 = ReconcileEventSchema(job_id=JOB_ID, guild_id=100, phase=0, level="info", message="Start")
    ev2 = ReconcileEventSchema(
        job_id=JOB_ID, guild_id=100, phase=6, level="success", message="Done", terminal=True
    )
    redis.get.side_effect = ["100", ev1.model_dump_json()]
    redis.lrange = AsyncMock(return_value=[ev1.model_dump_json(), ev2.model_dump_json()])
    pubsub = Mock(subscribe=AsyncMock(), unsubscribe=AsyncMock(), aclose=AsyncMock())
    redis.pubsub.return_value = pubsub

    async with open_ws(api_app, headers=auth_headers) as output:
        assert (await asyncio.wait_for(output.get(), timeout=2))["type"] == "websocket.accept"
        first = ReconcileEventSchema.model_validate_json(
            (await asyncio.wait_for(output.get(), timeout=2))["text"]
        )
        second = ReconcileEventSchema.model_validate_json(
            (await asyncio.wait_for(output.get(), timeout=2))["text"]
        )
        closed = await asyncio.wait_for(output.get(), timeout=2)

    assert first == ev1
    assert second == ev2
    assert closed["type"] == "websocket.close"
    assert closed["code"] == 1000
