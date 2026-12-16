"""FastAPI control-plane application entrypoint for VisionBOT."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import aiohttp
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api.discord_rest import DiscordRestClient
from app.api.routes import auth, guilds, ws
from app.api.security import validate_jwt_configuration
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.db.session import close_db_and_redis, get_redis_client, get_session_factory

logger = logging.getLogger("visionbot.api.main")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage async aiohttp, PostgreSQL, and Redis resources cleanly."""
    settings: Settings = get_settings()
    configure_logging(settings.log_level)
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

    @app.get("/ready", tags=["health"])
    async def readiness_check() -> JSONResponse:
        """Readiness probe verifying PostgreSQL and Redis connectivity."""
        pg_status = "ok"
        redis_status = "ok"
        try:
            async with asyncio.timeout(3.0):
                session_factory = get_session_factory(settings)
                async with session_factory() as session:
                    await session.execute(text("SELECT 1"))
        except (SQLAlchemyError, OSError, TimeoutError) as exc:
            logger.warning("Readiness PostgreSQL check failed: %s", exc)
            pg_status = "error"

        try:
            async with asyncio.timeout(3.0):
                redis = getattr(app.state, "redis", None) or get_redis_client(settings)
                await redis.ping()
        except (RedisError, OSError, TimeoutError) as exc:
            logger.warning("Readiness Redis check failed: %s", exc)
            redis_status = "error"

        ready = pg_status == "ok" and redis_status == "ok"
        return JSONResponse(
            status_code=status.HTTP_200_OK if ready else status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "ready" if ready else "degraded",
                "service": "visionbot-api",
                "postgres": pg_status,
                "redis": redis_status,
            },
        )

    return app


app = create_app()
