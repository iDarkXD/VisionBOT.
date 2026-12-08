# ==============================================================================
# VisionBOT Backend Multi-Stage Dockerfile (FastAPI Control Plane & Discord Bot)
# ==============================================================================

FROM python:3.12-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PIP_NO_CACHE_DIR=1

WORKDIR /build

RUN pip install --no-cache-dir uv

COPY pyproject.toml ./
RUN uv venv /opt/venv \
    && VIRTUAL_ENV=/opt/venv uv pip install --no-cache -r pyproject.toml

# ------------------------------------------------------------------------------

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH"

RUN groupadd --gid 10001 visionbot \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --create-home visionbot

WORKDIR /app

COPY --from=builder --chown=visionbot:visionbot /opt/venv /opt/venv
COPY --chown=visionbot:visionbot alembic.ini ./
COPY --chown=visionbot:visionbot alembic ./alembic
COPY --chown=visionbot:visionbot app ./app

USER visionbot

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
