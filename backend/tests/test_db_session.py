from unittest.mock import AsyncMock

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.db import session


def test_postgres_settings_escape_credential_delimiters() -> None:
    settings = Settings(_env_file=None, database_url="", postgres_password="qa@pass:word/%")

    assert make_url(settings.sqlalchemy_database_url).password == "qa@pass:word/%"


async def test_shutdown_disposes_postgres_even_if_redis_close_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = AsyncMock()
    redis.aclose.side_effect = RedisConnectionError("offline")
    engine = AsyncMock()
    monkeypatch.setattr(session, "_redis_client", redis)
    monkeypatch.setattr(session, "_engine", engine)
    monkeypatch.setattr(session, "_session_factory", object())

    with pytest.raises(RedisConnectionError):
        await session.close_db_and_redis()

    redis.aclose.assert_awaited_once()
    engine.dispose.assert_awaited_once()
    assert session._redis_client is session._engine is session._session_factory is None
