"""FastAPI control-plane application entrypoint for VisionBOT."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import aiohttp
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.discord_rest import DiscordRestClient
from app.api.routes import auth, guilds, ws
from app.api.security import validate_jwt_configuration
from app.core.config import Settings, get_settings
from app.db.session import close_db_and_redis, get_redis_client

logger = logging.getLogger("visionbot.api.main")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage async aiohttp, PostgreSQL, and Redis resources cleanly."""
    settings: Settings = get_settings()
    validate_jwt_configuration(settings)
    try:
        async with aiohttp.ClientSession() as http_session:
            app.state.http_session = http_session
            app.state.discord_client = DiscordRestClient(http_session, settings)
            app.state.redis = get_redis_client(settings)
            logger.info("VisionBOT FastAPI control plane started (env=%s).", settings.environment)
            yield
    finally:
        await close_db_and_redis()
        logger.info("VisionBOT FastAPI control plane shut down cleanly.")


def create_app() -> FastAPI:
    """Create and configure the VisionBOT FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title="VisionBOT Control Plane API",
        version="0.1.0",
        description="Zero-Trust declarative Infrastructure-as-Code API for Discord servers.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.parsed_cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Discord-Access-Token"],
    )

    app.include_router(auth.router)
    app.include_router(guilds.router)
    app.include_router(ws.router)

    @app.get("/health", tags=["health"])
    async def health_check() -> dict[str, str]:
        """Liveness probe endpoint."""
        return {"status": "ok", "service": "visionbot-api"}

    return app


app = create_app()
