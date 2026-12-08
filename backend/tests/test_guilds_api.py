import os
from collections.abc import AsyncIterator
from dataclasses import replace
from typing import Any
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from redis.asyncio import Redis
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import job_guild_key
from app.api.discord_rest import ActorGuildContext, DiscordAPIError
from app.core.config import Settings, get_settings
from app.db.models import Guild, GuildSnapshot
from app.db.session import get_db_session
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import GuildTreeSchema


@pytest.fixture
def fake_db(api_app: FastAPI) -> Mock:
    session = Mock(spec=AsyncSession)
    api_app.dependency_overrides[get_db_session] = lambda: session
    api_app.state.redis = Mock(spec=Redis)
    return session


@pytest.mark.parametrize(
    ("plan", "expected"),
    [
        ({"guild_id": 101}, 422),
        ({"roles": [{"id": 300, "name": "New name", "extra": True}]}, 422),
        ({"roles": [{"id": 300, "name": "New name", "position": 10}]}, 403),
        ({"roles": [{"id": 300, "name": "New name", "is_default": True}]}, 403),
        ({"roles": [{"id": 100, "name": "@everyone", "delete": True}]}, 403),
        ({"roles": [{"temp_id": "new", "name": "Elevated", "permissions": 8}]}, 403),
        ({"roles": [{"temp_id": "new", "name": "Elevated", "position": 10}]}, 403),
        (
            {
                "channels": [
                    {
                        "temp_id": "new",
                        "name": "general",
                        "overwrites": [{"target_type": "member", "target_id": 200, "allow": 1024}],
                    }
                ]
            },
            403,
        ),
    ],
)
async def test_deploy_denies_invalid_or_unauthorized_changes_before_side_effects(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
    plan: dict[str, Any],
    expected: int,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    body = {"plan": {"guild_id": 100, "guild_name": "Server", **plan}}

    response = await api_client.post("/guilds/100/deploy", json=body, headers=auth_headers)

    assert response.status_code == expected
    fake_db.commit.assert_not_awaited()
    api_app.state.redis.pipeline.assert_not_called()


async def test_tree_requires_live_guild_access(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
) -> None:
    fetch = api_app.state.discord_client.fetch_actor_guild_context
    fetch.return_value = replace(actor_context, actor_permissions=0)
    assert (await api_client.get("/guilds/100/tree", headers=auth_headers)).status_code == 403
    fetch.side_effect = DiscordAPIError(502, "offline")
    assert (await api_client.get("/guilds/100/tree", headers=auth_headers)).status_code == 502
    fetch.side_effect = None
    fetch.return_value = actor_context
    response = await api_client.get("/guilds/100/tree", headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["guild_id"] == "100"
    fetch.assert_awaited_with(100, 200)


async def test_deploy_does_not_enqueue_if_snapshot_fails(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    fake_db.commit = AsyncMock(side_effect=SQLAlchemyError("offline"))
    response = await api_client.post(
        "/guilds/100/deploy",
        json={"plan": actor_context.live_tree.model_dump(mode="json")},
        headers=auth_headers,
    )

    assert response.status_code == 500
    fake_db.rollback.assert_awaited_once()
    api_app.state.redis.pipeline.assert_not_called()


async def test_deploy_persists_snapshot_before_queue_and_rollback_is_guild_scoped(
    api_app: FastAPI,
    api_client: AsyncClient,
    api_settings: Settings,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    migrated_database: async_sessionmaker[AsyncSession],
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
    tree = actor_context.live_tree.model_dump(mode="json")
    async with migrated_database.begin() as session:
        session.add_all([Guild(id=100, name="Server"), Guild(id=101, name="Other")])
        await session.flush()
        target = GuildSnapshot(guild_id=100, kind="manual", tree=tree)
        foreign = GuildSnapshot(guild_id=101, kind="manual", tree={**tree, "guild_id": 101})
        session.add_all([target, foreign])

    job_ids: list[str] = []
    async with Redis.from_url(redis_url, decode_responses=True) as redis:
        api_app.state.redis = redis
        try:
            denied = await api_client.post(
                f"/guilds/100/rollback/{foreign.id}", headers=auth_headers
            )
            assert denied.status_code == 404
            assert await redis.xlen(stream) == 0
            response = await api_client.post(
                "/guilds/100/deploy", json={"plan": tree}, headers=auth_headers
            )
            assert response.status_code == 202
            accepted = response.json()
            job_ids.append(accepted["job_id"])
            ((_, fields),) = await redis.xrange(stream)
            job = ReconcileJobSchema.model_validate_json(fields["payload"])
            assert job.job_id == accepted["job_id"]
            assert job.actor_id == 200
            assert job.snapshot_id == accepted["pre_deploy_snapshot_id"]
            assert await redis.get(job_guild_key(job.job_id)) == "100"
            async with migrated_database() as session:
                backup = await session.get(GuildSnapshot, job.snapshot_id)
                assert backup.kind == "pre_deploy"
                assert GuildTreeSchema.model_validate(backup.tree) == actor_context.live_tree

            rolled_back = await api_client.post(
                f"/guilds/100/rollback/{target.id}", headers=auth_headers
            )
            assert rolled_back.status_code == 202
            job_ids.append(rolled_back.json()["job_id"])
            _, fields = (await redis.xrevrange(stream, count=1))[0]
            rollback_job = ReconcileJobSchema.model_validate_json(fields["payload"])
            assert rollback_job.source == "api_rollback"
            assert rollback_job.snapshot_id == str(target.id)

            failing_redis = Mock(spec=Redis)
            failing_redis.pipeline.side_effect = RedisConnectionError("offline")
            api_app.state.redis = failing_redis
            failed = await api_client.post(
                "/guilds/100/deploy", json={"plan": tree}, headers=auth_headers
            )
            assert failed.status_code == 503
            assert await redis.xlen(stream) == 2
            async with migrated_database() as session:
                backups = await session.scalar(
                    select(func.count())
                    .select_from(GuildSnapshot)
                    .where(GuildSnapshot.guild_id == 100, GuildSnapshot.kind == "pre_deploy")
                )
                assert backups == 3
        finally:
            await redis.delete(stream, *(job_guild_key(job_id) for job_id in job_ids))
