"""Persistence operations shared by the bot's commands, worker, and control plane."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Guild, ResourceIdMapping


async def ensure_guild(
    session: AsyncSession, *, guild_id: int, name: str, icon_hash: str | None
) -> None:
    """Insert or refresh guild metadata without overwriting dynamic module settings."""
    now = datetime.now(UTC)
    await session.execute(
        insert(Guild)
        .values(id=guild_id, name=name, icon_hash=icon_hash, updated_at=now)
        .on_conflict_do_update(
            index_elements=[Guild.id],
            set_={
                "name": name,
                "icon_hash": icon_hash,
                "updated_at": now,
            },
        )
    )


async def upsert_resource_mapping(
    session: AsyncSession,
    *,
    guild_id: int,
    resource_kind: str,
    source_id: int,
    current_id: int,
) -> None:
    """Persist guild-scoped original snapshot ID -> latest recreated Discord ID mapping."""
    stmt = (
        insert(ResourceIdMapping)
        .values(
            guild_id=guild_id,
            resource_kind=resource_kind,
            source_id=source_id,
            current_id=current_id,
            updated_at=datetime.now(UTC),
        )
        .on_conflict_do_update(
            index_elements=[
                ResourceIdMapping.guild_id,
                ResourceIdMapping.resource_kind,
                ResourceIdMapping.source_id,
            ],
            set_={
                "current_id": current_id,
                "updated_at": datetime.now(UTC),
            },
        )
    )
    await session.execute(stmt)


async def load_resource_mappings(
    session: AsyncSession,
    *,
    guild_id: int,
) -> tuple[dict[int, int], dict[int, int], dict[int, int]]:
    """Load persisted guild-scoped (roles, categories, channels) source_id -> current_id maps."""
    stmt = select(ResourceIdMapping).where(ResourceIdMapping.guild_id == guild_id)
    rows = (await session.execute(stmt)).scalars().all()

    roles: dict[int, int] = {}
    categories: dict[int, int] = {}
    channels: dict[int, int] = {}
    for row in rows:
        if row.resource_kind == "role":
            roles[row.source_id] = row.current_id
        elif row.resource_kind == "category":
            categories[row.source_id] = row.current_id
        elif row.resource_kind == "channel":
            channels[row.source_id] = row.current_id
    return roles, categories, channels
