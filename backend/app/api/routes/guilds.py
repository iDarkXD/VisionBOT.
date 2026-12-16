"""Zero-Trust guild tree, snapshot, deploy, and rollback control-plane routes."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_discord_client, get_redis, job_guild_key
from app.api.discord_rest import (
    PERM_ADMINISTRATOR,
    PERM_BAN_MEMBERS,
    PERM_KICK_MEMBERS,
    PERM_MANAGE_CHANNELS,
    PERM_MANAGE_ROLES,
    PERM_MODERATE_MEMBERS,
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
from app.core.settings_cache import invalidate_cached_guild_settings
from app.db.models import AuditLog, Guild, GuildSnapshot, ModerationCase
from app.db.repository import ensure_guild, load_resource_mappings
from app.db.session import get_db_session
from app.schemas.api import (
    AuditLogEntrySchema,
    AuthenticatedUserSchema,
    CreateModerationCaseRequestSchema,
    CreateSnapshotRequestSchema,
    DeployAcceptedResponse,
    DeployRequestSchema,
    GuildMemberSummarySchema,
    GuildSettingsResponseSchema,
    GuildSettingsUpdateSchema,
    MemberRolesUpdateSchema,
    MemberTimeoutRequestSchema,
    ModerationCaseSchema,
    PanicLockdownRequestSchema,
    PanicLockdownResponseSchema,
    RollbackRequestSchema,
    SnapshotDetailSchema,
    SnapshotSummarySchema,
    UpdateModerationCaseRequestSchema,
)
from app.schemas.jobs import (
    AntiNukeSettingsSchema,
    AntiRaidSettingsSchema,
    LogsSettingsSchema,
    ModerationSettingsSchema,
    ReconcileJobSchema,
)
from app.schemas.structure import GuildTreeSchema

logger = logging.getLogger("visionbot.api.guilds")

router = APIRouter(prefix="/guilds", tags=["guilds"])


async def _load_authorized_context(
    *,
    guild_id: int,
    actor_id: int,
    discord_client: DiscordRestClient,
    include_channels: bool = True,
) -> ActorGuildContext:
    """Fetch live Discord guild context and enforce Administrator/Manage Guild access."""
    try:
        if include_channels:
            context = await discord_client.fetch_actor_guild_context(guild_id, actor_id)
        else:
            context = await discord_client.fetch_actor_guild_context(
                guild_id, actor_id, include_channels=False
            )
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


async def _persist_snapshot(
    *,
    db: AsyncSession,
    context: ActorGuildContext,
    actor_id: int,
    kind: str,
    label: str | None,
) -> GuildSnapshot:
    """Persist a guild snapshot in PostgreSQL."""
    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        snapshot = GuildSnapshot(
            guild_id=context.guild_id,
            kind=kind,
            label=label,
            created_by=actor_id,
            tree=context.live_tree.model_dump(mode="json"),
        )
        db.add(snapshot)
        await db.commit()
        await db.refresh(snapshot)
        return snapshot
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to save %s snapshot for guild %s: %s", kind, context.guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to persist {kind} snapshot.",
        ) from exc


async def _persist_pre_deploy_snapshot(
    *,
    db: AsyncSession,
    context: ActorGuildContext,
    actor_id: int,
    label: str | None,
) -> GuildSnapshot:
    """Persist an automatic pre_deploy snapshot in PostgreSQL before enqueuing a job."""
    return await _persist_snapshot(
        db=db,
        context=context,
        actor_id=actor_id,
        kind="pre_deploy",
        label=label or "Automatic pre_deploy snapshot",
    )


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
        include_channels=False,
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
    "/{guild_id}/snapshots",
    response_model=SnapshotSummarySchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_guild_snapshot(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    body: CreateSnapshotRequestSchema | None = None,
) -> SnapshotSummarySchema:
    """Capture and persist a manual guild snapshot from the live Discord structure."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
    )
    label = (body.label if body is not None else None) or "Manual dashboard snapshot"
    snapshot = await _persist_snapshot(
        db=db,
        context=context,
        actor_id=current_user.user_id,
        kind="manual",
        label=label,
    )
    return SnapshotSummarySchema(
        id=snapshot.id,
        guild_id=snapshot.guild_id,
        kind=snapshot.kind,
        label=snapshot.label,
        created_by=snapshot.created_by,
        created_at=snapshot.created_at,
    )


@router.get("/{guild_id}/snapshots/{snapshot_id}", response_model=SnapshotDetailSchema)
async def get_guild_snapshot_detail(
    guild_id: int,
    snapshot_id: UUID,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> SnapshotDetailSchema:
    """Return a stored snapshot's full serialized GuildTreeSchema."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        stmt = select(GuildSnapshot).where(
            GuildSnapshot.id == snapshot_id,
            GuildSnapshot.guild_id == guild_id,
        )
        snapshot = (await db.execute(stmt)).scalar_one_or_none()
    except SQLAlchemyError as exc:
        logger.error("Failed to fetch snapshot %s for guild %s: %s", snapshot_id, guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch guild snapshot.",
        ) from exc

    if snapshot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Snapshot not found for this guild.",
        )

    try:
        tree = GuildTreeSchema.model_validate(snapshot.tree)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stored snapshot payload is corrupted.",
        ) from exc

    return SnapshotDetailSchema(
        id=snapshot.id,
        guild_id=snapshot.guild_id,
        created_by=snapshot.created_by,
        label=snapshot.label or "Snapshot",
        created_at=snapshot.created_at,
        tree=tree,
    )


@router.delete("/{guild_id}/snapshots/{snapshot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_guild_snapshot(
    guild_id: int,
    snapshot_id: UUID,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    """Delete a stored PostgreSQL snapshot strictly scoped to guild_id."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        stmt = select(GuildSnapshot).where(
            GuildSnapshot.id == snapshot_id,
            GuildSnapshot.guild_id == guild_id,
        )
        snapshot = (await db.execute(stmt)).scalar_one_or_none()
        if snapshot is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Snapshot not found for this guild.",
            )
        label = snapshot.label or str(snapshot_id)
        await db.delete(snapshot)
        db.add(
            AuditLog(
                guild_id=guild_id,
                actor_id=current_user.user_id,
                action="snapshot_delete",
                status="success",
                summary=f"Deleted snapshot '{label}'.",
                details={"snapshot_id": str(snapshot_id)},
            )
        )
        await db.commit()
    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to delete snapshot %s for guild %s: %s", snapshot_id, guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete guild snapshot.",
        ) from exc

    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _parse_guild_settings(raw_settings: object) -> GuildSettingsResponseSchema:
    """Safely parse Guild.settings JSONB into GuildSettingsResponseSchema."""
    data = raw_settings if isinstance(raw_settings, dict) else {}
    mod_raw = data.get("moderation")
    antiraid_raw = data.get("antiraid")
    antinuke_raw = data.get("antinuke")
    logs_raw = data.get("logs")
    moderation = (
        ModerationSettingsSchema.model_validate(mod_raw)
        if isinstance(mod_raw, dict)
        else ModerationSettingsSchema()
    )
    antiraid = (
        AntiRaidSettingsSchema.model_validate(antiraid_raw)
        if isinstance(antiraid_raw, dict)
        else AntiRaidSettingsSchema()
    )
    antinuke = (
        AntiNukeSettingsSchema.model_validate(antinuke_raw)
        if isinstance(antinuke_raw, dict)
        else AntiNukeSettingsSchema()
    )
    logs = (
        LogsSettingsSchema.model_validate(logs_raw)
        if isinstance(logs_raw, dict)
        else LogsSettingsSchema()
    )
    return GuildSettingsResponseSchema(
        moderation=moderation,
        antiraid=antiraid,
        antinuke=antinuke,
        logs=logs,
    )


@router.get("/{guild_id}/settings", response_model=GuildSettingsResponseSchema)
async def get_guild_settings(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> GuildSettingsResponseSchema:
    """Fetch dynamic moderation and logging settings for an authorized guild."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        db_guild = await db.get(Guild, guild_id)
    except SQLAlchemyError as exc:
        logger.error("Failed to fetch settings for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to load guild settings.",
        ) from exc

    if db_guild is None:
        return GuildSettingsResponseSchema()
    try:
        return _parse_guild_settings(db_guild.settings)
    except ValidationError:
        return GuildSettingsResponseSchema()


@router.patch("/{guild_id}/settings", response_model=GuildSettingsResponseSchema)
async def update_guild_settings(
    guild_id: int,
    body: GuildSettingsUpdateSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> GuildSettingsResponseSchema:
    """Update dynamic moderation/logs settings in PostgreSQL and invalidate bot cache."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        db_guild = await db.get(Guild, guild_id)
        current_settings = (
            dict(db_guild.settings)
            if db_guild is not None and isinstance(db_guild.settings, dict)
            else {}
        )
        updated_sections: list[str] = []
        if body.moderation is not None:
            current_settings["moderation"] = body.moderation.model_dump(mode="json")
            updated_sections.append("moderation")
        if body.antiraid is not None:
            current_settings["antiraid"] = body.antiraid.model_dump(mode="json")
            updated_sections.append("antiraid")
        if body.antinuke is not None:
            current_settings["antinuke"] = body.antinuke.model_dump(mode="json")
            updated_sections.append("antinuke")
        if body.logs is not None:
            current_settings["logs"] = body.logs.model_dump(mode="json")
            updated_sections.append("logs")

        if db_guild is not None:
            db_guild.settings = current_settings
        if updated_sections:
            db.add(
                AuditLog(
                    guild_id=guild_id,
                    actor_id=current_user.user_id,
                    action="settings_update",
                    status="success",
                    summary=f"Updated module settings: {', '.join(updated_sections)}.",
                    details={"sections": updated_sections},
                )
            )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to update settings for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist guild settings.",
        ) from exc

    await invalidate_cached_guild_settings(redis, guild_id)
    return _parse_guild_settings(current_settings)


@router.get("/{guild_id}/audit-logs", response_model=list[AuditLogEntrySchema])
async def list_guild_audit_logs(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    action: Annotated[str | None, Query(min_length=1, max_length=64)] = None,
    status_filter: Annotated[str | None, Query(alias="status", min_length=1, max_length=32)] = None,
    actor_id: Annotated[int | None, Query(ge=1)] = None,
    search: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
) -> list[AuditLogEntrySchema]:
    """List PostgreSQL audit log entries strictly scoped to guild_id with optional filters."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        stmt = select(AuditLog).where(AuditLog.guild_id == guild_id)
        if action:
            stmt = stmt.where(AuditLog.action == action.strip())
        if status_filter:
            stmt = stmt.where(AuditLog.status == status_filter.strip())
        if actor_id is not None:
            stmt = stmt.where(AuditLog.actor_id == actor_id)
        if search and search.strip():
            escaped = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            stmt = stmt.where(AuditLog.summary.ilike(f"%{escaped}%", escape="\\"))
        stmt = stmt.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit)
        rows = (await db.execute(stmt)).scalars().all()
    except SQLAlchemyError as exc:
        logger.error("Failed to list audit logs for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch guild audit logs.",
        ) from exc

    return [
        AuditLogEntrySchema(
            id=row.id,
            guild_id=row.guild_id,
            actor_id=row.actor_id,
            job_id=row.job_id,
            action=row.action,
            status=row.status,
            summary=row.summary,
            details=row.details if isinstance(row.details, dict) else {},
            created_at=row.created_at,
        )
        for row in rows
    ]


def _member_top_role_position(context: ActorGuildContext, role_ids: list[int]) -> int:
    return max(
        (
            int(context.roles_by_id[role_id].get("position", 0))
            for role_id in role_ids
            if role_id in context.roles_by_id
        ),
        default=0,
    )


@router.get("/{guild_id}/members", response_model=list[GuildMemberSummarySchema])
async def list_guild_members(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    limit: Annotated[int, Query(ge=1, le=250)] = 100,
    search: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
) -> list[GuildMemberSummarySchema]:
    """List live guild members for role assignment and moderation."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        members = await discord_client.fetch_guild_members(guild_id, limit=limit)
    except DiscordAPIError as exc:
        if exc.status_code in (401, 403, 404):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bot lacks permission or Server Members Intent to list guild members.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to fetch guild members from Discord API.",
        ) from exc

    if search and search.strip():
        needle = search.strip().lower()
        members = [
            member
            for member in members
            if needle in member.username.lower()
            or needle in member.display_name.lower()
            or needle in str(member.user_id)
        ]
    return members


@router.patch("/{guild_id}/members/{member_id}/roles", response_model=GuildMemberSummarySchema)
async def update_guild_member_roles(
    guild_id: int,
    member_id: int,
    body: MemberRolesUpdateSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> GuildMemberSummarySchema:
    """Update a guild member's roles with strict Zero-Trust hierarchy verification."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    if not context.actor_is_admin and not (context.actor_permissions & PERM_MANAGE_ROLES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: actor lacks Manage Roles permission.",
        )
    if (
        context.bot_permissions is not None
        and not (context.bot_permissions & PERM_ADMINISTRATOR)
        and not (context.bot_permissions & PERM_MANAGE_ROLES)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bot lacks Manage Roles permission in this guild.",
        )

    try:
        target_member = await discord_client.fetch_guild_member(guild_id, member_id)
    except DiscordAPIError as exc:
        if exc.status_code == 404:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target member not found in this guild.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to inspect target member from Discord API.",
        ) from exc

    target_top = _member_top_role_position(context, target_member.role_ids)
    if (
        member_id != current_user.user_id
        and not context.actor_is_owner
        and (member_id == context.owner_id or target_top >= context.actor_top_role_position)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: actor role does not outrank target member.",
        )

    requested_ids = [role_id for role_id in dict.fromkeys(body.role_ids) if role_id != guild_id]
    current_set = set(target_member.role_ids) - {guild_id}
    requested_set = set(requested_ids)
    changed_ids = current_set ^ requested_set

    for role_id in changed_ids:
        role_data = context.roles_by_id.get(role_id)
        if role_data is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Role {role_id} does not exist in guild {guild_id}.",
            )
        if bool(role_data.get("managed", False)):
            role_label = role_data.get("name", role_id)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot modify managed integration role '{role_label}'.",
            )
        role_pos = int(role_data.get("position", 0))
        if role_pos >= context.bot_top_role_position:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Bot role does not outrank role '{role_data.get('name', role_id)}'.",
            )
        if not context.actor_is_owner and role_pos >= context.actor_top_role_position:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Actor role does not outrank role '{role_data.get('name', role_id)}'.",
            )
        if role_id in requested_set and not context.actor_is_admin:
            role_perms = int(role_data.get("permissions", 0))
            if role_perms & ~context.actor_permissions:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Zero-Trust denial: cannot assign a role with unowned permissions.",
                )

    try:
        updated = await discord_client.update_member_roles(
            guild_id,
            member_id,
            requested_ids,
            reason=body.reason or f"Role update by {current_user.username}",
        )
    except DiscordAPIError as exc:
        if exc.status_code in (403, 404):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Discord rejected role assignment due to permission or hierarchy rules.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to update member roles with Discord API.",
        ) from exc

    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        db.add(
            AuditLog(
                guild_id=guild_id,
                actor_id=current_user.user_id,
                action="member_roles_update",
                status="success",
                summary=f"Updated roles for {updated.username} ({len(requested_ids)} roles).",
                details={
                    "target_member_id": str(member_id),
                    "added_role_ids": [str(rid) for rid in sorted(requested_set - current_set)],
                    "removed_role_ids": [str(rid) for rid in sorted(current_set - requested_set)],
                },
            )
        )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning("Failed to record member role audit log for guild %s: %s", guild_id, exc)

    return updated


@router.post("/{guild_id}/members/{member_id}/timeout", response_model=GuildMemberSummarySchema)
async def timeout_guild_member(
    guild_id: int,
    member_id: int,
    body: MemberTimeoutRequestSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> GuildMemberSummarySchema:
    """Apply or clear a communication timeout on a member with Zero-Trust hierarchy checks."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    if not context.actor_is_admin and not (context.actor_permissions & PERM_MODERATE_MEMBERS):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: actor lacks Moderate Members permission.",
        )
    if (
        context.bot_permissions is not None
        and not (context.bot_permissions & PERM_ADMINISTRATOR)
        and not (context.bot_permissions & PERM_MODERATE_MEMBERS)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bot lacks Moderate Members permission in this guild.",
        )
    if member_id == context.owner_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: cannot timeout the guild owner.",
        )

    try:
        target_member = await discord_client.fetch_guild_member(guild_id, member_id)
    except DiscordAPIError as exc:
        if exc.status_code == 404:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target member not found in this guild.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to inspect target member from Discord API.",
        ) from exc

    target_top = _member_top_role_position(context, target_member.role_ids)
    if target_top >= context.bot_top_role_position:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bot role does not outrank target member.",
        )
    if not context.actor_is_owner and target_top >= context.actor_top_role_position:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: actor role does not outrank target member.",
        )

    try:
        updated = await discord_client.timeout_member(
            guild_id,
            member_id,
            body.duration_minutes,
            reason=body.reason or f"Timeout set by {current_user.username}",
        )
    except DiscordAPIError as exc:
        if exc.status_code in (403, 404):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Discord rejected timeout due to permission or hierarchy rules.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to timeout member with Discord API.",
        ) from exc

    action_label = (
        "Cleared timeout"
        if body.duration_minutes == 0
        else f"Timed out for {body.duration_minutes}m"
    )
    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        db.add(
            AuditLog(
                guild_id=guild_id,
                actor_id=current_user.user_id,
                action="member_timeout",
                status="success",
                summary=f"{action_label} on {updated.username}.",
                details={
                    "target_member_id": str(member_id),
                    "duration_minutes": body.duration_minutes,
                    "reason": body.reason,
                },
            )
        )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning("Failed to record member timeout audit log for guild %s: %s", guild_id, exc)

    return updated


def _serialize_case(row: ModerationCase) -> ModerationCaseSchema:
    return ModerationCaseSchema(
        id=row.id,
        guild_id=row.guild_id,
        case_number=row.case_number,
        target_user_id=row.target_user_id,
        moderator_id=row.moderator_id,
        action=row.action,
        reason=row.reason,
        strikes=row.strikes,
        active=row.active,
        expires_at=row.expires_at,
        details=row.details if isinstance(row.details, dict) else {},
        created_at=row.created_at,
    )


def _enforce_target_member_hierarchy(
    context: ActorGuildContext,
    target_id: int,
    target_role_ids: list[int],
) -> None:
    if target_id == context.owner_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: cannot moderate the guild owner.",
        )
    target_top = _member_top_role_position(context, target_role_ids)
    if target_top >= context.bot_top_role_position:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bot role does not outrank target member.",
        )
    if not context.actor_is_owner and target_top >= context.actor_top_role_position:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: actor role does not outrank target member.",
        )


@router.get("/{guild_id}/cases", response_model=list[ModerationCaseSchema])
async def list_guild_cases(
    guild_id: int,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    target_user_id: Annotated[int | None, Query(ge=1)] = None,
    active_only: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ModerationCaseSchema]:
    """List numbered moderation cases scoped to guild_id."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        stmt = select(ModerationCase).where(ModerationCase.guild_id == guild_id)
        if target_user_id is not None:
            stmt = stmt.where(ModerationCase.target_user_id == target_user_id)
        if active_only:
            stmt = stmt.where(ModerationCase.active.is_(True))
        stmt = stmt.order_by(ModerationCase.case_number.desc()).limit(limit)
        rows = (await db.execute(stmt)).scalars().all()
    except SQLAlchemyError as exc:
        logger.error("Failed to list moderation cases for guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch moderation cases.",
        ) from exc

    return [_serialize_case(row) for row in rows]


@router.post(
    "/{guild_id}/cases",
    response_model=ModerationCaseSchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_guild_case(
    guild_id: int,
    body: CreateModerationCaseRequestSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> ModerationCaseSchema:
    """Create a numbered moderation case and optionally enforce the Discord sanction."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )

    if body.execute_action and body.action in {
        "timeout",
        "kick",
        "ban",
        "quarantine",
        "unquarantine",
    }:
        perm_needed = {
            "timeout": (PERM_MODERATE_MEMBERS, "Moderate Members"),
            "kick": (PERM_KICK_MEMBERS, "Kick Members"),
            "ban": (PERM_BAN_MEMBERS, "Ban Members"),
            "quarantine": (PERM_MANAGE_ROLES, "Manage Roles"),
            "unquarantine": (PERM_MANAGE_ROLES, "Manage Roles"),
        }[body.action]
        if not context.actor_is_admin and not (context.actor_permissions & perm_needed[0]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Zero-Trust denial: actor lacks {perm_needed[1]} permission.",
            )
        if (
            context.bot_permissions is not None
            and not (context.bot_permissions & PERM_ADMINISTRATOR)
            and not (context.bot_permissions & perm_needed[0])
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Bot lacks {perm_needed[1]} permission in this guild.",
            )

        target_member = None
        try:
            target_member = await discord_client.fetch_guild_member(guild_id, body.target_user_id)
        except DiscordAPIError as exc:
            if exc.status_code != 404 or body.action != "ban":
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND
                    if exc.status_code == 404
                    else status.HTTP_502_BAD_GATEWAY,
                    detail="Target member could not be verified with Discord API.",
                ) from exc

        if target_member is not None:
            _enforce_target_member_hierarchy(context, body.target_user_id, target_member.role_ids)

        audit_reason = body.reason or f"Case created by {current_user.username}"
        try:
            if body.action == "timeout":
                await discord_client.timeout_member(
                    guild_id,
                    body.target_user_id,
                    body.duration_minutes or 10,
                    reason=audit_reason,
                )
            elif body.action == "kick":
                await discord_client.kick_member(guild_id, body.target_user_id, reason=audit_reason)
            elif body.action == "ban":
                await discord_client.ban_member(guild_id, body.target_user_id, reason=audit_reason)
            elif body.action in {"quarantine", "unquarantine"} and target_member is not None:
                db_guild = await db.get(Guild, guild_id)
                parsed = _parse_guild_settings(db_guild.settings if db_guild else {})
                q_role_id = parsed.antiraid.quarantine_role_id or parsed.antinuke.quarantine_role_id
                if q_role_id is None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=(
                            "No Quarantine Role configured under Anti-Raid / Anti-Nuke settings."
                        ),
                    )
                next_roles = set(target_member.role_ids)
                if body.action == "quarantine":
                    next_roles.add(q_role_id)
                else:
                    next_roles.discard(q_role_id)
                await discord_client.update_member_roles(
                    guild_id,
                    body.target_user_id,
                    sorted(next_roles),
                    reason=audit_reason,
                )
        except HTTPException:
            raise
        except DiscordAPIError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Discord rejected {body.action}: {exc.detail}",
            ) from exc

    try:
        await ensure_guild(
            db,
            guild_id=context.guild_id,
            name=context.guild_name,
            icon_hash=context.guild_icon,
        )
        db_guild = await db.get(Guild, guild_id)
        expiry_days = _parse_guild_settings(
            db_guild.settings if db_guild else {}
        ).moderation.strike_expiry_days
        max_stmt = select(func.coalesce(func.max(ModerationCase.case_number), 0)).where(
            ModerationCase.guild_id == guild_id
        )
        next_number = int((await db.execute(max_stmt)).scalar_one()) + 1
        expires_at = datetime.now(UTC) + timedelta(days=expiry_days) if body.strikes > 0 else None
        case_row = ModerationCase(
            guild_id=guild_id,
            case_number=next_number,
            target_user_id=body.target_user_id,
            moderator_id=current_user.user_id,
            action=body.action,
            reason=body.reason,
            strikes=body.strikes,
            active=True,
            expires_at=expires_at,
            details={"executed": body.execute_action},
        )
        db.add(case_row)
        db.add(
            AuditLog(
                guild_id=guild_id,
                actor_id=current_user.user_id,
                action=f"case_{body.action}",
                status="success",
                summary=(
                    f"Case #{next_number} ({body.action}) against `{body.target_user_id}`"
                    f"{f': {body.reason}' if body.reason else ''}."
                ),
                details={
                    "case_number": next_number,
                    "target_user_id": str(body.target_user_id),
                    "strikes": body.strikes,
                },
            )
        )
        await db.commit()
        await db.refresh(case_row)
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to create moderation case in guild %s: %s", guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist moderation case.",
        ) from exc

    return _serialize_case(case_row)


@router.patch("/{guild_id}/cases/{case_id}", response_model=ModerationCaseSchema)
async def update_guild_case(
    guild_id: int,
    case_id: UUID,
    body: UpdateModerationCaseRequestSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> ModerationCaseSchema:
    """Revoke or update the reason of an existing moderation case."""
    await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=False,
    )
    try:
        stmt = select(ModerationCase).where(
            ModerationCase.id == case_id,
            ModerationCase.guild_id == guild_id,
        )
        case_row = (await db.execute(stmt)).scalar_one_or_none()
        if case_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Moderation case not found for this guild.",
            )
        if body.active is not None:
            case_row.active = body.active
        if body.reason is not None:
            case_row.reason = body.reason
        await db.commit()
        await db.refresh(case_row)
    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.error("Failed to update case %s in guild %s: %s", case_id, guild_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update moderation case.",
        ) from exc

    return _serialize_case(case_row)


@router.post("/{guild_id}/defense/lockdown", response_model=PanicLockdownResponseSchema)
async def toggle_guild_panic_lockdown(
    guild_id: int,
    body: PanicLockdownRequestSchema,
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> PanicLockdownResponseSchema:
    """Activate or deactivate reversible Wick-style Panic Lockdown across guild channels."""
    context = await _load_authorized_context(
        guild_id=guild_id,
        actor_id=current_user.user_id,
        discord_client=discord_client,
        include_channels=True,
    )
    if not context.actor_is_admin and not (context.actor_permissions & PERM_MANAGE_CHANNELS):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Zero-Trust denial: requires Manage Channels permission for lockdown.",
        )
    if (
        context.bot_permissions is not None
        and not (context.bot_permissions & PERM_ADMINISTRATOR)
        and not (context.bot_permissions & PERM_MANAGE_CHANNELS)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bot lacks Manage Channels permission to lock channels.",
        )

    await ensure_guild(
        db,
        guild_id=context.guild_id,
        name=context.guild_name,
        icon_hash=context.guild_icon,
    )
    db_guild = await db.get(Guild, guild_id)
    current_settings = (
        dict(db_guild.settings)
        if db_guild is not None and isinstance(db_guild.settings, dict)
        else {}
    )
    parsed = _parse_guild_settings(current_settings)
    antiraid_dict = parsed.antiraid.model_dump(mode="json")

    target_slowmode = (
        body.slowmode_seconds
        if body.slowmode_seconds is not None
        else max(5, parsed.antiraid.lockdown_slowmode_seconds)
    )
    channels_updated = 0

    if body.enable:
        saved_slowmodes = dict(current_settings.get("lockdown_state", {}))
        text_channels = [
            ch
            for ch in context.live_tree.channels
            if ch.id is not None and ch.type in {"text", "announcement"}
        ][:20]
        for ch in text_channels:
            if ch.id == parsed.antiraid.log_channel_id:
                continue
            saved_slowmodes.setdefault(str(ch.id), ch.slowmode_delay)
            if ch.slowmode_delay < target_slowmode:
                try:
                    await discord_client.patch_channel(
                        ch.id,
                        {"rate_limit_per_user": target_slowmode},
                        reason=f"VisionBOT Panic Lockdown by {current_user.username}",
                    )
                    channels_updated += 1
                except DiscordAPIError:
                    continue
        current_settings["lockdown_state"] = saved_slowmodes
        antiraid_dict["panic_active"] = True
        message = f"Panic Lockdown activated across {channels_updated} channel(s)."
    else:
        saved_slowmodes = current_settings.get("lockdown_state", {})
        if isinstance(saved_slowmodes, dict):
            for ch_id_str, orig_delay in saved_slowmodes.items():
                if not str(ch_id_str).isdecimal():
                    continue
                try:
                    await discord_client.patch_channel(
                        int(ch_id_str),
                        {"rate_limit_per_user": int(orig_delay)},
                        reason=f"VisionBOT Lockdown lifted by {current_user.username}",
                    )
                    channels_updated += 1
                except DiscordAPIError:
                    continue
        current_settings.pop("lockdown_state", None)
        antiraid_dict["panic_active"] = False
        target_slowmode = 0
        message = f"Panic Lockdown deactivated; restored {channels_updated} channel(s)."

    current_settings["antiraid"] = antiraid_dict
    if db_guild is not None:
        db_guild.settings = current_settings
    db.add(
        AuditLog(
            guild_id=guild_id,
            actor_id=current_user.user_id,
            action="panic_lockdown",
            status="enforced",
            summary=message,
            details={"enable": body.enable, "channels_updated": channels_updated},
        )
    )
    await db.commit()
    await invalidate_cached_guild_settings(redis, guild_id)

    return PanicLockdownResponseSchema(
        panic_active=body.enable,
        channels_updated=channels_updated,
        slowmode_seconds=target_slowmode,
        message=message,
    )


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
