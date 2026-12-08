"""JWT creation, verification, and FastAPI authentication dependencies."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError

from app.core.config import Settings, get_settings
from app.schemas.api import AuthenticatedUserSchema

_bearer_scheme = HTTPBearer(auto_error=False)
JWT_ISSUER = "visionbot"


def validate_jwt_configuration(settings: Settings) -> None:
    """Reject missing, example, and undersized JWT signing keys."""
    key = settings.jwt_secret_key
    required_bytes = {"HS256": 32, "HS384": 48, "HS512": 64}[settings.jwt_algorithm]
    if key.startswith(("replace_with_", "change_me")) or len(key.strip().encode()) < required_bytes:
        raise RuntimeError(
            "Configure JWT_SECRET_KEY with a strong, environment-specific signing key."
        )


def create_access_token(
    user: AuthenticatedUserSchema,
    *,
    settings: Settings | None = None,
) -> tuple[str, int]:
    """Mint a signed JWT for the authenticated Discord user and return (token, expires_in_sec)."""
    cfg = settings or get_settings()
    validate_jwt_configuration(cfg)
    now = datetime.now(UTC)
    expires_delta = timedelta(minutes=cfg.jwt_expire_minutes)
    exp = now + expires_delta

    payload: dict[str, Any] = {
        "iss": JWT_ISSUER,
        "sub": str(user.user_id),
        "username": user.username,
        "avatar": user.avatar,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, cfg.jwt_secret_key, algorithm=cfg.jwt_algorithm)
    return token, int(expires_delta.total_seconds())


def decode_access_token(
    token: str,
    *,
    settings: Settings | None = None,
) -> AuthenticatedUserSchema:
    """Validate and decode a VisionBOT JWT, raising ValueError on any failure."""
    user, _ = decode_access_session(token, settings=settings)
    return user


def decode_access_session(
    token: str, *, settings: Settings | None = None
) -> tuple[AuthenticatedUserSchema, int]:
    """Verify the signed identity and return its expiration for long-lived connections."""
    cfg = settings or get_settings()
    validate_jwt_configuration(cfg)
    try:
        payload = jwt.decode(
            token,
            cfg.jwt_secret_key,
            algorithms=[cfg.jwt_algorithm],
            issuer=JWT_ISSUER,
            options={"require": ["sub", "exp", "iat", "iss"]},
        )
    except InvalidTokenError as exc:
        raise ValueError("Invalid or expired JWT.") from exc

    raw_sub = payload.get("sub")
    username = payload.get("username")
    if not isinstance(raw_sub, str) or not raw_sub.isdigit() or not isinstance(username, str):
        raise ValueError("JWT payload is missing required user claims.")

    avatar = payload.get("avatar")
    if avatar is not None and not isinstance(avatar, str):
        raise ValueError("JWT avatar claim must be a string or null.")

    return (
        AuthenticatedUserSchema(user_id=int(raw_sub), username=username, avatar=avatar),
        int(payload["exp"]),
    )


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthenticatedUserSchema:
    """FastAPI dependency enforcing a valid Bearer JWT."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Bearer authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        return decode_access_token(credentials.credentials, settings=settings)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
