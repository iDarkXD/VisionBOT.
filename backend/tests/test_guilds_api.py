import os
from collections.abc import AsyncIterator
from dataclasses import replace
from datetime import UTC, datetime
from types import SimpleNamespace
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


async def test_deploy_enforces_granular_manage_roles_and_manage_channels(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
) -> None:
    # Actor has Manage Guild (1 << 5) only -> denied for role creation
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    role_resp = await api_client.post(
        "/guilds/100/deploy",
        json={
            "plan": {
                "guild_id": 100,
                "guild_name": "Server",
                "roles": [{"temp_id": "r1", "name": "Mod"}],
            }
        },
        headers=auth_headers,
    )
    assert role_resp.status_code == 403
    assert "Manage Roles" in role_resp.json()["detail"]

    # Actor has Manage Guild only -> denied for channel creation
    chan_resp = await api_client.post(
        "/guilds/100/deploy",
        json={
            "plan": {
                "guild_id": 100,
                "guild_name": "Server",
                "channels": [{"temp_id": "c1", "name": "chat"}],
            }
        },
        headers=auth_headers,
    )
    assert chan_resp.status_code == 403
    assert "Manage Channels" in chan_resp.json()["detail"]

    # Actor has Manage Roles + Manage Channels, but bot lacks Manage Channels -> denied
    api_app.state.discord_client.fetch_actor_guild_context.return_value = replace(
        actor_context,
        actor_permissions=(1 << 5) | (1 << 4) | (1 << 28),
        bot_permissions=(1 << 28),
    )
    bot_denied = await api_client.post(
        "/guilds/100/deploy",
        json={
            "plan": {
                "guild_id": 100,
                "guild_name": "Server",
                "channels": [{"temp_id": "c1", "name": "chat"}],
            }
        },
        headers=auth_headers,
    )
    assert bot_denied.status_code == 403
    assert "Bot lacks Manage Channels" in bot_denied.json()["detail"]
    fake_db.commit.assert_not_awaited()


async def test_settings_audit_logs_and_manual_snapshot_endpoints(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
) -> None:
    api_app.state.discord_client.fetch_actor_guild_context.return_value = actor_context
    db_guild = Guild(
        id=100,
        name="Server",
        settings={"moderation": {"enabled": True, "block_invites": True}},
    )
    fake_db.get = AsyncMock(return_value=db_guild)
    fake_db.commit = AsyncMock()
    fake_db.refresh = AsyncMock(
        side_effect=lambda snap: (
            setattr(snap, "id", uuid4()) or setattr(snap, "created_at", datetime.now(UTC))
        )
    )
    fake_db.execute = AsyncMock()
    api_app.state.redis.delete = AsyncMock()

    get_settings_resp = await api_client.get("/guilds/100/settings", headers=auth_headers)
    assert get_settings_resp.status_code == 200
    assert get_settings_resp.json()["moderation"]["enabled"] is True
    assert get_settings_resp.json()["logs"]["enabled"] is False

    patch_resp = await api_client.patch(
        "/guilds/100/settings",
        json={"logs": {"enabled": True, "track_messages": False}},
        headers=auth_headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["logs"]["enabled"] is True
    assert patch_resp.json()["logs"]["track_messages"] is False
    api_app.state.redis.delete.assert_awaited_once_with("visionbot:guild_settings:100")

    audit_row = SimpleNamespace(
        id=uuid4(),
        guild_id=100,
        actor_id=200,
        job_id=None,
        action="settings_update",
        status="success",
        summary="Updated settings",
        details={"sections": ["logs"]},
        created_at=datetime.now(UTC),
    )
    fake_db.execute.return_value = Mock(
        scalars=Mock(return_value=Mock(all=Mock(return_value=[audit_row])))
    )
    logs_resp = await api_client.get(
        "/guilds/100/audit-logs?limit=10&offset=0", headers=auth_headers
    )
    assert logs_resp.status_code == 200
    assert len(logs_resp.json()) == 1
    assert logs_resp.json()[0]["action"] == "settings_update"

    snap_resp = await api_client.post(
        "/guilds/100/snapshots", json={"label": "Manual"}, headers=auth_headers
    )
    assert snap_resp.status_code == 201
    assert snap_resp.json()["kind"] == "manual"
    assert snap_resp.json()["label"] == "Manual"


async def test_snapshot_detail_delete_and_member_management_endpoints(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
) -> None:
    from app.schemas.api import GuildMemberSummarySchema

    snapshot_uuid = uuid4()
    api_app.state.discord_client.fetch_actor_guild_context.return_value = replace(
        actor_context,
        actor_permissions=(1 << 3),  # Administrator
        actor_top_role_position=20,
        bot_top_role_position=15,
        roles_by_id={
            100: {
                "id": "100",
                "name": "@everyone",
                "position": 0,
                "permissions": "0",
                "managed": False,
            },
            10: {"id": "10", "name": "Member", "position": 5, "permissions": "0", "managed": False},
            30: {
                "id": "30",
                "name": "AboveBot",
                "position": 18,
                "permissions": "0",
                "managed": False,
            },
        },
    )

    stored_snap = SimpleNamespace(
        id=snapshot_uuid,
        guild_id=100,
        created_by=200,
        label="Pre-edit",
        created_at=datetime.now(UTC),
        tree=actor_context.live_tree.model_dump(mode="json"),
    )
    fake_db.execute = AsyncMock(
        return_value=Mock(scalar_one_or_none=Mock(return_value=stored_snap))
    )
    fake_db.delete = AsyncMock()
    fake_db.commit = AsyncMock()

    detail_resp = await api_client.get(
        f"/guilds/100/snapshots/{snapshot_uuid}", headers=auth_headers
    )
    assert detail_resp.status_code == 200
    assert detail_resp.json()["label"] == "Pre-edit"
    assert detail_resp.json()["tree"]["guild_id"] == "100"

    del_resp = await api_client.delete(
        f"/guilds/100/snapshots/{snapshot_uuid}", headers=auth_headers
    )
    assert del_resp.status_code == 204
    fake_db.delete.assert_awaited_once_with(stored_snap)

    member_sample = GuildMemberSummarySchema(
        user_id=555,
        username="alex",
        display_name="Alex",
        role_ids=[10],
    )
    api_app.state.discord_client.fetch_guild_members = AsyncMock(return_value=[member_sample])
    api_app.state.discord_client.fetch_guild_member = AsyncMock(return_value=member_sample)
    api_app.state.discord_client.update_member_roles = AsyncMock(
        return_value=GuildMemberSummarySchema(
            user_id=555,
            username="alex",
            display_name="Alex",
            role_ids=[],
        )
    )
    api_app.state.discord_client.timeout_member = AsyncMock(
        return_value=GuildMemberSummarySchema(
            user_id=555,
            username="alex",
            display_name="Alex",
            role_ids=[10],
            communication_disabled_until=datetime.now(UTC),
        )
    )

    members_resp = await api_client.get("/guilds/100/members?search=alex", headers=auth_headers)
    assert members_resp.status_code == 200
    assert members_resp.json()[0]["username"] == "alex"

    # Zero-Trust check: assigning role above bot top role fails with 403
    bad_roles_resp = await api_client.patch(
        "/guilds/100/members/555/roles",
        json={"role_ids": ["10", "30"]},
        headers=auth_headers,
    )
    assert bad_roles_resp.status_code == 403

    ok_roles_resp = await api_client.patch(
        "/guilds/100/members/555/roles",
        json={"role_ids": []},
        headers=auth_headers,
    )
    assert ok_roles_resp.status_code == 200
    assert ok_roles_resp.json()["role_ids"] == []

    # Owner timeout must be denied with 403
    owner_timeout_resp = await api_client.post(
        f"/guilds/100/members/{actor_context.owner_id}/timeout",
        json={"duration_minutes": 10},
        headers=auth_headers,
    )
    assert owner_timeout_resp.status_code == 403

    ok_timeout_resp = await api_client.post(
        "/guilds/100/members/555/timeout",
        json={"duration_minutes": 10, "reason": "Cooldown"},
        headers=auth_headers,
    )
    assert ok_timeout_resp.status_code == 200
    assert ok_timeout_resp.json()["communication_disabled_until"] is not None


async def test_cases_and_reversible_panic_lockdown_endpoints(
    api_app: FastAPI,
    api_client: AsyncClient,
    auth_headers: dict[str, str],
    actor_context: ActorGuildContext,
    fake_db: Mock,
) -> None:
    from app.schemas.structure import ChannelSchema, GuildTreeSchema

    case_uuid = uuid4()
    api_app.state.discord_client.fetch_actor_guild_context.return_value = replace(
        actor_context,
        actor_permissions=(1 << 3),
        actor_top_role_position=20,
        bot_top_role_position=15,
        live_tree=GuildTreeSchema(
            guild_id=100,
            guild_name="Server",
            channels=[
                ChannelSchema(id=1001, name="general", type="text", slowmode_delay=0),
                ChannelSchema(id=1002, name="mod-log", type="text", slowmode_delay=0),
            ],
        ),
    )

    db_guild = Guild(
        id=100,
        name="Server",
        settings={
            "antiraid": {"enabled": True, "log_channel_id": "1002", "lockdown_slowmode_seconds": 20}
        },
    )
    fake_db.get = AsyncMock(return_value=db_guild)
    fake_db.commit = AsyncMock()
    fake_db.refresh = AsyncMock(
        side_effect=lambda row: (
            setattr(row, "id", case_uuid)
            or setattr(row, "created_at", datetime.now(UTC))
            or setattr(row, "details", {"executed": True})
        )
    )
    fake_db.execute = AsyncMock(return_value=Mock(scalar_one=Mock(return_value=0)))
    api_app.state.discord_client.patch_channel = AsyncMock()
    api_app.state.redis.delete = AsyncMock()

    create_case_resp = await api_client.post(
        "/guilds/100/cases",
        json={"target_user_id": "555", "action": "warn", "reason": "Test warning", "strikes": 1},
        headers=auth_headers,
    )
    assert create_case_resp.status_code == 201
    assert create_case_resp.json()["case_number"] == 1
    assert create_case_resp.json()["strikes"] == 1

    lock_resp = await api_client.post(
        "/guilds/100/defense/lockdown",
        json={"enable": True},
        headers=auth_headers,
    )
    assert lock_resp.status_code == 200
    assert lock_resp.json()["panic_active"] is True
    assert lock_resp.json()["channels_updated"] == 1
    assert db_guild.settings["lockdown_state"] == {"1001": 0}

    unlock_resp = await api_client.post(
        "/guilds/100/defense/lockdown",
        json={"enable": False},
        headers=auth_headers,
    )
    assert unlock_resp.status_code == 200
    assert unlock_resp.json()["panic_active"] is False
    assert "lockdown_state" not in db_guild.settings
