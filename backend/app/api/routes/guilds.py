"""Zero-Trust guild tree, snapshot, deploy, and rollback control-plane routes."""

from __future__ import annotations

import logging
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_discord_client, get_redis, job_guild_key
from app.api.discord_rest import (
    ActorGuildContext,
    DiscordAPIError,
    DiscordRestClient,
    ZeroTrustDeniedError,
    validate_plan_hierarchy,
)
from app.api.rollback import build_rollback_plan
from app.api.security import get_current_user
from app.core.config import Settings, get_settings
from app.core.reconcile_events import JOB_EVENT_TTL_SECONDS
from app.db.models import GuildSnapshot
from app.db.repository import ensure_guild, load_resource_mappings
from app.db.session import get_db_session
from app.schemas.api import (
    AuthenticatedUserSchema,
    DeployAcceptedResponse,
    DeployRequestSchema,
    RollbackRequestSchema,
    SnapshotSummarySchema,
)
from app.schemas.jobs import ReconcileJobSchema
from app.schemas.structure import GuildTreeSchema

logger = logging.getLogger("visionbot.api.guilds")

router = APIRouter(prefix="/guilds", tags=["guilds"])


async def _load_authorized_context(
    *,
    guild_id: int,
    actor_id: int,
    discord_client: DiscordRestClient,
) -> ActorGuildContext:
    """Fetch live Discord guild context and enforce Administrator/Manage Guild access."""
    try:
        context = await discord_client.fetch_actor_guild_context(guild_id, actor_id)
    except DiscordAPIError as exc:
        if exc.status_code in (401, 403, 404):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: unable to verify guild management permissions.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to verify guild state with Discord API.",
        ) from exc

    if not context.actor_can_manage_guild:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: requires Administrator or Manage Guild permission.",
        )
    return context


async def _persist_pre_deploy_snapshot(
    *,
    db: AsyncSession,
    context: ActorGuildContext,
    actor_id: int,
    label: str | None,
) -> GuildSnapshot:
    """Persist an automatic pre_deploy snapshot in PostgreSQL before enqueuing a job."""
    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        snapshot = GuildSnapshot(
            guild_id=context.guild_id,
            kind="pre_deploy",
            label=label or "Automatic pre_deploy snapshot",
            created_by=actor_id,
            tree=context.live_tree.model_dump(mode="json"),
        )
        db.add(snapshot)
        await db.commit()
        await db.refresh(snapshot)
        return snapshot
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to save pre_deploy snapshot for guild %s: %s", context.guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist pre_deploy snapshot.",
        ) from exc


async def _enqueue_reconcile_job(
    *,
    redis: Redis,
    settings: Settings,
    job: ReconcileJobSchema,
) -> None:
    """Enqueue a validated ReconcileJobSchema onto the Redis Stream."""
    try:
        async with redis.pipeline(transaction=True) as pipeline:
            pipeline.xadd(settings.redis_reconcile_stream, {"payload": job.model_dump_json()})
            pipeline.set(job_guild_key(job.job_id), str(job.guild_id), ex=JOB_EVENT_TTL_SECONDS)
            await pipeline.execute()
    except RedisError as exc:
        logger.error(
            "Failed to enqueue reconcile job %s for guild %s: %s",
            job.job_id,
            job.guild_id,
            exc,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to enqueue reconciliation job in Redis.",
        ) from exc


@router.get("/{guild_id}/tree", response_model=GuildTreeSchema)
async def get_guild_tree(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
) -> GuildTreeSchema:
    """Return the validated live GuildTreeSchema for an authorized administrator."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
    )
    return context.live_tree


@router.get("/{guild_id}/snapshots", response_model=list[SnapshotSummarySchema])
async def list_guild_snapshots(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> list[SnapshotSummarySchema]:
    """List stored PostgreSQL snapshots strictly scoped to guild_id."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
    )
    try:
        stmt = (
            select(GuildSnapshot)
            .where(GuildSnapshot.guild_id == guild_id)
            .order_by(GuildSnapshot.created_at.desc())
            .limit(50)
        )
        rows = (await db.execute(stmt)).scalars().all()
    except SQLAlchemyError as exc:
        logger.error("Failed to list snapshots for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch guild snapshots.",
        ) from exc

    return [
        SnapshotSummarySchema(
            id=row.id,
            guild_id=row.guild_id,
            kind=row.kind,
            label=row.label,
            created_by=row.created_by,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.post(
    "/{guild_id}/deploy",
    response_model=DeployAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def deploy_guild_tree(
    guild_id: int,
    body: DeployRequestSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    redis: Annotated[Redis, Depends(get_redis)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DeployAcceptedResponse:
    """Validate Zero-Trust permissions/hierarchy, save pre_deploy snapshot, and enqueue job."""
    if body.plan.guild_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Plan guild_id ({body.plan.guild_id}) does not match path guild_id ({guild_id})."
            ),
        )

    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
    )

    try:
        validate_plan_hierarchy(context, body.plan)
    except ZeroTrustDeniedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc

    pre_snapshot = await _persist_pre_deploy_snapshot(
        db=db,
        context=context,
        actor_id=current_user.user_id,
        label=body.label,
    )

    job_id = uuid4().hex
    job = ReconcileJobSchema(
        job_id=job_id,
        guild_id=guild_id,
        actor_id=current_user.user_id,
        source="api_deploy",
        snapshot_id=str(pre_snapshot.id),
        plan=body.plan,
    )
    await _enqueue_reconcile_job(redis=redis, settings=settings, job=job)

    return DeployAcceptedResponse(
        job_id=job_id,
        guild_id=guild_id,
        pre_deploy_snapshot_id=pre_snapshot.id,
        ws_url=f"/ws/guilds/{guild_id}/jobs/{job_id}",
    )


@router.post(
    "/{guild_id}/rollback/{snapshot_id}",
    response_model=DeployAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def rollback_guild_snapshot(
    guild_id: int,
    snapshot_id: UUID,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    redis: Annotated[Redis, Depends(get_redis)],
    settings: Annotated[Settings, Depends(get_settings)],
    body: RollbackRequestSchema | None = None,
) -> DeployAcceptedResponse:
    """Validate Zero-Trust access, prevent cross-guild IDOR, and enqueue snapshot rollback."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
    )

    try:
        stmt = select(GuildSnapshot).where(
            GuildSnapshot.id == snapshot_id,
            GuildSnapshot.guild_id == guild_id,
        )
        target_snapshot = (await db.execute(stmt)).scalar_one_or_none()
    except SQLAlchemyError as exc:
        logger.error("Failed to fetch snapshot %s for guild %s: %s", snapshot_id, guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load snapshot from database.",
        ) from exc

    if target_snapshot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Snapshot not found for this guild.",
        )

    try:
        target_tree = GuildTreeSchema.model_validate(target_snapshot.tree)
    except ValidationError as exc:
        logger.error("Corrupted snapshot %s in database: %s", snapshot_id, exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stored snapshot tree failed schema validation.",
        ) from exc

    if target_tree.guild_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Snapshot guild_id mismatch.",
        )

    try:
        persisted_roles, persisted_cats, persisted_chans = await load_resource_mappings(
            db,
            guild_id=guild_id,
        )
    except SQLAlchemyError as exc:
        logger.error("Failed to load resource mappings for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load rollback resource mappings.",
        ) from exc

    rollback_plan = build_rollback_plan(
        context.live_tree,
        target_tree,
        persisted_role_map=persisted_roles,
        persisted_category_map=persisted_cats,
        persisted_channel_map=persisted_chans,
    )

    try:
        validate_plan_hierarchy(context, rollback_plan)
    except ZeroTrustDeniedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc

    label = (body.label if body is not None else None) or f"Pre-rollback before {snapshot_id}"
    pre_snapshot = await _persist_pre_deploy_snapshot(
        db=db,
        context=context,
        actor_id=current_user.user_id,
        label=label,
    )

    job_id = uuid4().hex
    job = ReconcileJobSchema(
        job_id=job_id,
        guild_id=guild_id,
        actor_id=current_user.user_id,
        source="api_rollback",
        snapshot_id=str(target_snapshot.id),
        plan=rollback_plan,
    )
    await _enqueue_reconcile_job(redis=redis, settings=settings, job=job)

    return DeployAcceptedResponse(
        job_id=job_id,
        guild_id=guild_id,
        pre_deploy_snapshot_id=pre_snapshot.id,
        ws_url=f"/ws/guilds/{guild_id}/jobs/{job_id}",
    )
