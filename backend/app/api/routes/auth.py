"""Discord OAuth2 validation and VisionBOT JWT issuance routes."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.api.deps import get_discord_client
from app.api.discord_rest import DiscordAPIError, DiscordRestClient
from app.api.security import create_access_token, get_current_user
from app.core.config import Settings, get_settings
from app.schemas.api import (
    AuthenticatedUserSchema,
    AuthTokenResponse,
    DiscordCodeExchangeRequest,
    DiscordTokenSessionRequest,
    GuildSummarySchema,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/discord/exchange", response_model=AuthTokenResponse)
async def exchange_discord_code(
    body: DiscordCodeExchangeRequest,
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    """Exchange a Discord OAuth2 authorization code and mint a signed VisionBOT JWT."""
    if body.redirect_uri is not None and body.redirect_uri != settings.discord_redirect_uri:
        raise HTTPException(status_code=400, detail="Unexpected Discord OAuth2 redirect URI.")
    try:
        discord_token = await discord_client.exchange_oauth_code(
            body.code,
            redirect_uri=body.redirect_uri,
        )
        user = await discord_client.fetch_oauth_user(discord_token)
    except DiscordAPIError as exc:
        if exc.status_code in (400, 401):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Discord OAuth2 code exchange failed.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to communicate with Discord OAuth2.",
        ) from exc

    access_token, expires_in = create_access_token(user, settings=settings)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=user,
    )


@router.post("/discord/session", response_model=AuthTokenResponse)
async def exchange_discord_access_token(
    body: DiscordTokenSessionRequest,
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    """Validate a Discord OAuth2 access token (e.g. from Auth.js) and mint a VisionBOT JWT."""
    try:
        user = await discord_client.fetch_oauth_user(body.discord_access_token)
    except DiscordAPIError as exc:
        if exc.status_code in (400, 401):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Discord access token.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to verify Discord user session.",
        ) from exc

    access_token, expires_in = create_access_token(user, settings=settings)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=user,
    )


@router.get("/me", response_model=AuthenticatedUserSchema)
async def get_me(
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
) -> AuthenticatedUserSchema:
    """Return the currently authenticated user identity from the VisionBOT JWT."""
    return current_user


@router.get("/guilds", response_model=list[GuildSummarySchema])
async def list_manageable_guilds(
    current_user: Annotated[AuthenticatedUserSchema, Depends(get_current_user)],
    discord_client: Annotated[DiscordRestClient, Depends(get_discord_client)],
    x_discord_access_token: str | None = Header(default=None, alias="X-Discord-Access-Token"),
) -> list[GuildSummarySchema]:
    """List Discord guilds where the authenticated user holds Administrator or Manage Guild."""
    if not x_discord_access_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing X-Discord-Access-Token header.",
        )
    try:
        oauth_user = await discord_client.fetch_oauth_user(x_discord_access_token)
        if oauth_user.user_id != current_user.user_id:
            raise HTTPException(status_code=403, detail="Discord and VisionBOT identities differ.")
        return await discord_client.fetch_user_manageable_guilds(x_discord_access_token)
    except DiscordAPIError as exc:
        if exc.status_code == 401:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Discord access token.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to fetch guilds from Discord.",
        ) from exc
