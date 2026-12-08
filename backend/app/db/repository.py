"""Persistence operations shared by the bot's commands and worker."""

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Guild


async def ensure_guild(
    session: AsyncSession, *, guild_id: int, name: str, icon_hash: str | None
) -> None:
    """Insert the guild if absent without overwriting existing module settings."""
    await session.execute(
        insert(Guild)
        .values(id=guild_id, name=name, icon_hash=icon_hash)
        .on_conflict_do_nothing(index_elements=[Guild.id])
    )
