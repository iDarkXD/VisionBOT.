import asyncio
import os
from collections.abc import AsyncIterator
from pathlib import Path
from unittest.mock import Mock
from uuid import uuid4

import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.discord_rest import ActorGuildContext, DiscordRestClient
from app.api.security import create_access_token
from app.core.config import Settings, get_settings
from app.main import create_app
from app.schemas.api import AuthenticatedUserSchema
from app.schemas.structure import GuildTreeSchema

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture
def api_settings() -> Settings:
    return Settings(
        _env_file=None,
        jwt_secret_key="visionbot-test-signing-key-for-authentication-only",
        environment="test",
        discord_client_id="500",
    )


@pytest.fixture
def api_app(api_settings: Settings) -> FastAPI:
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: api_settings
    app.state.discord_client = Mock(spec=DiscordRestClient)
    return app


@pytest.fixture
def actor_context() -> ActorGuildContext:
    return ActorGuildContext(
        guild_id=100,
        guild_name="Server",
        guild_icon=None,
        owner_id=999,
        actor_id=200,
        actor_permissions=1 << 5,
        actor_top_role_position=10,
        bot_top_role_position=20,
        roles_by_id={300: {"name": "Managers", "position": 10, "permissions": "32"}},
        live_tree=GuildTreeSchema(guild_id=100, guild_name="Server"),
    )


@pytest.fixture
def auth_headers(api_settings: Settings) -> dict[str, str]:
    token, _ = create_access_token(
        AuthenticatedUserSchema(user_id=200, username="tester"), settings=api_settings
    )
    return {"Authorization": f"Bearer {token}"}


@pytest_asyncio.fixture
async def api_client(api_app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=api_app), base_url="http://test") as client:
        yield client


@pytest_asyncio.fixture
async def migrated_database() -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    postgres_url = os.getenv("VISIONBOT_QA_POSTGRES_ADMIN_URL")
    if not postgres_url:
        pytest.skip("Requires VISIONBOT_QA_POSTGRES_ADMIN_URL")

    url = make_url(postgres_url)
    database = f"visionbot_qa_{uuid4().hex}"
    admin = create_async_engine(url, isolation_level="AUTOCOMMIT")
    engine = create_async_engine(url.set(database=database))
    config = Config(BACKEND_DIR / "alembic.ini")
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.attributes["database_url"] = url.set(database=database).render_as_string(
        hide_password=False
    )
    try:
        async with admin.connect() as connection:
            await connection.execute(text(f'CREATE DATABASE "{database}"'))
        await asyncio.to_thread(command.upgrade, config, "head")
        await asyncio.to_thread(command.check, config)
        yield async_sessionmaker(engine, expire_on_commit=False)
        await asyncio.to_thread(command.downgrade, config, "base")
        async with engine.connect() as connection:
            assert await connection.scalar(text("SELECT to_regclass('guild_snapshots')")) is None
    finally:
        await engine.dispose()
        try:
            async with admin.connect() as connection:
                await connection.execute(text(f'DROP DATABASE IF EXISTS "{database}"'))
        finally:
            await admin.dispose()
