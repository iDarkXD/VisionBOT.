from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import jwt
import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.api.discord_rest import DiscordAPIError, DiscordRestClient
from app.api.security import JWT_ISSUER, create_access_token
from app.core.config import Settings
from app.main import create_app
from app.schemas.api import AuthenticatedUserSchema


async def test_oauth_exchange_issues_a_jwt_for_the_verified_user(
    api_app: FastAPI, api_client: AsyncClient
) -> None:
    discord = api_app.state.discord_client
    discord.exchange_oauth_code.return_value = "discord-grant"
    discord.fetch_oauth_user.return_value = AuthenticatedUserSchema(user_id=200, username="tester")

    response = await api_client.post("/auth/discord/exchange", json={"code": "code"})
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
    me = await api_client.get("/auth/me", headers=headers)
    assert me.json() == {"user_id": "200", "username": "tester", "avatar": None}
    discord.fetch_oauth_user.assert_awaited_once_with("discord-grant")


@pytest.mark.parametrize(
    ("route", "body", "upstream_status", "expected"),
    [
        ("exchange", {"code": "invalid"}, 401, 401),
        ("session", {"discord_access_token": "expired"}, 401, 401),
        ("session", {"discord_access_token": "valid"}, 502, 502),
    ],
)
async def test_discord_errors_map_to_auth_http_status(
    api_app: FastAPI,
    api_client: AsyncClient,
    route: str,
    body: dict[str, str],
    upstream_status: int,
    expected: int,
) -> None:
    discord = api_app.state.discord_client
    discord.exchange_oauth_code.side_effect = DiscordAPIError(upstream_status, "mock")
    discord.fetch_oauth_user.side_effect = DiscordAPIError(upstream_status, "mock")

    assert (await api_client.post(f"/auth/discord/{route}", json=body)).status_code == expected


async def test_guild_listing_requires_same_discord_and_jwt_user(
    api_app: FastAPI, api_client: AsyncClient, auth_headers: dict[str, str]
) -> None:
    discord = api_app.state.discord_client
    discord.fetch_oauth_user.return_value = AuthenticatedUserSchema(user_id=201, username="other")
    headers = {**auth_headers, "X-Discord-Access-Token": "discord-grant"}

    assert (await api_client.get("/auth/guilds", headers=headers)).status_code == 403
    discord.fetch_user_manageable_guilds.assert_not_awaited()


@pytest.mark.parametrize("invalid_claim", ["exp", "iss", "signature"])
async def test_http_rejects_invalid_jwt(
    api_client: AsyncClient, api_settings: Settings, invalid_claim: str
) -> None:
    now = int(datetime.now(UTC).timestamp())
    claims = {"iat": now - 120, "exp": now + 60, "iss": JWT_ISSUER, "sub": "200", "username": "qa"}
    key = api_settings.jwt_secret_key
    if invalid_claim == "exp":
        claims["exp"] = now - 60
    elif invalid_claim == "iss":
        claims["iss"] = "wrong-issuer"
    else:
        key = "a different test signing key for the signature"
    token = jwt.encode(claims, key, algorithm="HS256")

    result = await api_client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert result.status_code == 401
    assert result.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize("key", ["", "short", "replace_with_a_long_random_256bit_secret"])
def test_signing_rejects_placeholder_or_weak_keys(api_settings: Settings, key: str) -> None:
    settings = api_settings.model_copy(update={"jwt_secret_key": key})
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_access_token(AuthenticatedUserSchema(user_id=200, username="qa"), settings=settings)


async def test_discord_grant_must_belong_to_visionbot(
    api_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    discord = DiscordRestClient(Mock(), api_settings)
    request = AsyncMock(
        return_value={"application": {"id": "501"}, "user": {"id": "200", "username": "qa"}}
    )
    monkeypatch.setattr(discord, "_request_json", request)

    with pytest.raises(DiscordAPIError) as error:
        await discord.fetch_oauth_user("other-application-grant")

    assert error.value.status_code == 401
    assert request.await_args.args == ("GET", "/oauth2/@me")
    request.return_value["application"]["id"] = "500"
    assert (await discord.fetch_oauth_user("own-grant")).user_id == 200


async def test_api_lifespan_closes_the_http_client(
    api_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.main.get_settings", lambda: api_settings)
    close_services = AsyncMock()
    monkeypatch.setattr("app.main.close_db_and_redis", close_services)
    monkeypatch.setattr("app.main.get_redis_client", Mock())
    app = create_app()

    async with app.router.lifespan_context(app):
        session = app.state.http_session
        assert not session.closed

    assert session.closed
    close_services.assert_awaited_once()
