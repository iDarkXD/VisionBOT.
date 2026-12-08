"""Async SQLAlchemy 2.0 engine/session factory and redis.asyncio client management."""

from __future__ import annotations

from collections.abc import AsyncIterator

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None
_redis_client: Redis | None = None


def create_async_engine_from_settings(settings: Settings | None = None) -> AsyncEngine:
    """Create a configured SQLAlchemy 2.0 AsyncEngine."""
    cfg = settings or get_settings()
    return create_async_engine(
        cfg.sqlalchemy_database_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        echo=False,
    )


def get_engine(settings: Settings | None = None) -> AsyncEngine:
    """Return process-wide singleton AsyncEngine."""
    global _engine
    if _engine is None:
        _engine = create_async_engine_from_settings(settings)
    return _engine


def get_session_factory(
    settings: Settings | None = None,
) -> async_sessionmaker[AsyncSession]:
    """Return process-wide singleton async_sessionmaker."""
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            bind=get_engine(settings),
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
    return _session_factory


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """Yield an AsyncSession for FastAPI dependencies or async context usage."""
    factory = get_session_factory()
    async with factory() as session:
        yield session


def create_redis_client(settings: Settings | None = None) -> Redis:
    """Create a new redis.asyncio client decoding UTF-8 responses."""
    cfg = settings or get_settings()
    return Redis.from_url(
        cfg.resolved_redis_url,
        encoding="utf-8",
        decode_responses=True,
    )


def get_redis_client(settings: Settings | None = None) -> Redis:
    """Return process-wide singleton redis.asyncio client."""
    global _redis_client
    if _redis_client is None:
        _redis_client = create_redis_client(settings)
    return _redis_client


async def close_db_and_redis() -> None:
    """Cleanly dispose AsyncEngine and close Redis connections on shutdown."""
    global _engine, _session_factory, _redis_client
    redis_client, engine = _redis_client, _engine
    _redis_client = None
    _engine = None
    _session_factory = None
    try:
        if redis_client is not None:
            await redis_client.aclose()
    finally:
        if engine is not None:
            await engine.dispose()
