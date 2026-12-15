# MASTER EXECUTION PLANNER: VISIONBOT (DUAL-AGENT WORKFLOW)

> **Propósito:** Plan maestro de arquitectura, ejecución y división de responsabilidades para construir **VisionBOT** de extremo a extremo.
> **Descripción:** Sistema distribuido de gestión declarativa (*Infrastructure-as-Code*) para servidores de Discord. Permite visualizar, modificar y desplegar estructuras completas (categorías, canales, roles, permisos y módulos dinámicos) desde un dashboard web con seguridad *Zero-Trust*, respaldos automáticos (*snapshots*) y ejecución tolerante a fallos.

---

## 1. DIVISIÓN DE RESPONSABILIDADES (EQUIPO DUAL)

| Rol | Agente | Responsabilidades Exclusivas |
| :--- | :--- | :--- |
| **Arquitecto Maestro & Constructor** | **Antigravity (Neon)** | Diseño de arquitectura, scaffolding del monorepo, Docker/infraestructura, núcleo del bot (`discord.py`, motor DAG, cogs), capa de persistencia (PostgreSQL + Alembic + Redis), plano de control (FastAPI + OAuth2/JWT + WebSockets) y Dashboard Web (Next.js 15 + Auth.js + Editor visual). |
| **QA, Calidad & Auditoría de Seguridad** | **Codex (GPT 6.2 SOL)** | Suite de pruebas unitarias y de integración (`backend/tests/`, mocks de Discord/Redis/DB), revisión de calidad y limpieza (`ruff check`, `ruff format`, tipado estricto, eliminación de deuda técnica), auditorías de seguridad *Zero-Trust* (OAuth2, JWT, jerarquía de roles, concurrencia, rate limits) y aprobación de compuerta (*Quality Gate*) entre hitos. |

### Protocolo de Handoff entre Hitos
1. **Construcción (Neon):** Implementa todos los entregables funcionales del hito actual sin placeholders (`# TODO`), manteniendo tipado estricto y asincronía pura.
2. **Auditoría y Testing (GPT 6.2 SOL):** Escribe y ejecuta los tests del hito, corre `ruff` / verificaciones de calidad, audita seguridad *Zero-Trust* y reporta o corrige hallazgos de limpieza/regresión.
3. **Compuerta de Avance (Quality Gate):** No se avanza al siguiente hito hasta que los entregables del hito actual estén completos, probados, sin errores de linter y auditados.

---

## 2. STACK TECNOLÓGICO OBLIGATORIO

- **Core del Bot:** Python 3.12+ | `discord.py` (v2.4+) heredando de `commands.AutoShardedBot`.
- **API & Plano de Control:** FastAPI (asíncrono) + Pydantic v2 + WebSockets (progreso en tiempo real).
- **Base de Datos Principal:** PostgreSQL 16 (JSONB para árboles y settings) + SQLAlchemy 2.0 (Async) + `asyncpg` + Alembic.
- **Bus de Eventos, Caché y Colas:** Redis 7 (`redis.asyncio` con *Redis Streams* y *Pub/Sub*).
- **Frontend (Dashboard):** Next.js 15 (App Router) + TypeScript + Tailwind CSS + Auth.js (Discord OAuth2).
- **Tooling & Calidad:** `uv` (gestor de paquetes Python) + Ruff (linter/formatter) + `pytest` / `pytest-asyncio`.

---

## 3. ARQUITECTURA Y REGLAS INQUEBRANTABLES

### A. Reglas de Código (Python)
1. **Tipado Estricto:** Anotaciones modernas (`dict[str, Any]`, `list[...]`, `|` para uniones) en TODAS las funciones y métodos.
2. **Asincronía Pura:** Prohibido usar librerías bloqueantes (`requests`, `time.sleep`, `psycopg2`). Usar exclusivamente `aiohttp`, `asyncio.sleep`, `asyncpg` y `redis.asyncio`.
3. **Validación Pydantic v2:** Todo payload entre Frontend, FastAPI, Redis y `discord.py` debe validarse con modelos `BaseModel` y `ConfigDict(extra="forbid")`.
4. **Manejo de Errores:** Prohibido `except Exception: pass`. Capturar excepciones específicas (`discord.Forbidden`, `discord.HTTPException`, `redis.RedisError`, `SQLAlchemyError`), registrar logs estructurados y publicar el estado de error hacia Redis.
5. **Desacoplamiento Estricto:** Los Cogs de `discord.py` nunca importan rutas de FastAPI, y FastAPI nunca muta objetos de Discord directamente. Toda comunicación entre el plano web y el bot ocurre vía **Redis Streams** (`visionbot:reconcile_jobs`) y **Redis Pub/Sub** (progreso/eventos).

### B. Reglas de Dominio (Discord API & DAG)
1. **Motor de Reconciliación (Orden DAG Obligatorio en 6 Fases):**
   - **Fase 1:** Crear roles nuevos (`id: null`, mapeando `temp_id` → ID real) y actualizar nombre/color/permisos de roles existentes.
   - **Fase 2:** Ordenar jerarquía de roles en bloque (`guild.edit_role_positions()`).
   - **Fase 3:** Crear categorías nuevas (`temp_id` → ID real) y actualizar existentes.
   - **Fase 4:** Crear/editar canales y aplicar `PermissionOverwrite` resolviendo `temp_id` de roles y categorías.
   - **Fase 5:** Ordenar posiciones de canales en bloque vía endpoint `PATCH /guilds/{guild_id}/channels` (o `channel.move()` controlado) dado que `discord.Guild` en `discord.py` v2.4+ no expone un método `edit_channel_positions()` directo.
   - **Fase 6:** Purga segura de canales/roles marcados con `"delete": true` (únicamente si no están protegidos).
2. **Rate Limits & Resiliencia:**
   - `asyncio.Semaphore(2)` por `guild_id` en el motor de reconciliación.
   - **Rate Guard de Renombrado (inyectable vía `Protocol` desde Hito 1, respaldado por Redis en Hito 2):** Discord limita renombrar/editar tópico de un canal a 2 veces cada 10 minutos. Registrar cada edición en Redis (`TTL 600s`) por `channel_id`; si alcanza 2 ediciones, omitir renombrado con advertencia en log y continuar sin bloquear el worker.
   - **Idempotencia:** Comparar estado actual vs. deseado antes de lanzar cualquier petición HTTP.
3. **Seguridad Zero-Trust:**
   - Verificar en tiempo real (vía REST API de Discord con `aiohttp` en FastAPI y revalidado por el worker del bot antes de ejecutar) que el actor posee `Administrator` o `Manage Guild`.
   - Validar jerarquía antes de mutar roles: `guild.me.top_role > target_role` y `actor_top_role > target_role`.
   - Guardar un snapshot `pre_deploy` automático en PostgreSQL antes de encolar cualquier reconciliación.

---

## 4. ESTRUCTURA DEL MONOREPO AUTORIZADA

```text
visionbot/
├── PLANNER.md                      # Este documento maestro
├── docker-compose.yml              # PostgreSQL 16 + Redis 7 (+ perfiles opcionales)
├── .env.example                    # Variables de entorno unificadas
├── backend/
│   ├── Dockerfile                  # Build multi-stage para API y Bot
│   ├── pyproject.toml              # Dependencias uv + reglas Ruff + pytest
│   ├── alembic.ini                 # Configuración de Alembic
│   ├── alembic/                    # Migraciones de base de datos
│   ├── tests/                      # [Codex / GPT 6.2 SOL] Tests unitarios/integración y auditoría
│   └── app/
│       ├── main.py                 # Entrypoint API FastAPI
│       ├── core/config.py          # Pydantic Settings
│       ├── schemas/structure.py    # Esquemas GuildTreeSchema, RoleSchema, ChannelSchema
│       ├── db/
│       │   ├── session.py          # AsyncEngine SQLAlchemy + cliente Redis
│       │   └── models.py           # Tablas: guilds, guild_snapshots, audit_logs
│       ├── api/routes/
│       │   ├── auth.py             # Validación OAuth2 Discord + emisión JWT
│       │   ├── guilds.py           # GET tree, POST deploy, POST rollback
│       │   └── ws.py               # WebSocket de progreso en tiempo real (Redis Pub/Sub)
│       └── bot/
│           ├── client.py           # AutoShardedBot + worker consumidor de Redis Streams
│           ├── core/
│           │   ├── snapshot.py     # Serializador Guild -> GuildTreeSchema
│           │   ├── reconciler.py   # Motor DAG de 6 fases
│           │   └── rate_guard.py   # Control en Redis de rate limits por canal/guild
│           └── cogs/
│               ├── structure.py    # Comandos /snapshot y /apply_snapshot
│               ├── admin.py        # Hot-reload de cogs (/cog reload) y diagnóstico
│               ├── moderation.py   # Módulo dinámico guiado por guilds.settings["moderation"]
│               └── logs.py         # Módulo dinámico de auditoría en Discord
└── frontend/                       # Next.js 15 + TypeScript + Tailwind + Auth.js
    ├── Dockerfile                  # Build multi-stage standalone para producción
    └── src/
        ├── app/                    # Rutas App Router (login, dashboard/[guildId])
        └── components/             # Editor visual Drag & Drop del árbol de estructura
```

---

## 5. HOJA DE RUTA DE EJECUCIÓN (4 HITOS)

### HITO 1: Base, Infraestructura Local, Núcleo del Bot y Motor DAG

**Estado de QA** · [Evaluación del Hito 1](QA-HITO-1.md).

- **Construcción (Neon):**
  - `docker-compose.yml`, `.env.example`, `backend/pyproject.toml`.
  - `backend/app/schemas/structure.py` (`GuildTreeSchema`, `RoleSchema`, `CategorySchema`, `ChannelSchema`, `PermissionOverwriteSchema` con `extra="forbid"`).
  - `backend/app/bot/core/snapshot.py` (serializador `discord.Guild` → `GuildTreeSchema`).
  - `backend/app/bot/core/reconciler.py` (motor DAG de 6 fases, `asyncio.Semaphore(2)`, idempotencia, protocolo `RateGuardProtocol` inyectable, y callback/publisher de progreso).
  - `backend/app/bot/cogs/structure.py` (`/snapshot`, `/apply_snapshot`) y `backend/app/bot/cogs/admin.py` (`/cog reload`, diagnóstico).
  - `backend/app/bot/client.py` (`AutoShardedBot` con carga de cogs).
- **QA & Auditoría (GPT 6.2 SOL):**
  - `backend/tests/test_schemas.py`, `backend/tests/test_snapshot.py`, `backend/tests/test_reconciler.py` (verificación del orden estricto de las 6 fases, resolución de `temp_id`, idempotencia, protección de borrado, manejo de `discord.Forbidden`/`HTTPException`).
  - Validación `ruff check`, `ruff format --check`, `pytest`.
- **Criterio de éxito:** El bot arranca con `AutoShardedBot`, exporta un servidor a JSON con `/snapshot`, reconcilia cambios localmente con `/apply_snapshot` y supera el *Quality Gate*.

---

### HITO 2: Persistencia (PostgreSQL + Alembic), Rate Guards (Redis), Worker y Cogs Dinámicos

**Estado de QA** · [Evaluación del Hito 2](QA-HITO-2.md).

- **Construcción (Neon):**
  - `backend/app/core/config.py` (Pydantic Settings).
  - `backend/app/db/session.py` (SQLAlchemy 2.0 `AsyncEngine`/`async_sessionmaker` + cliente `redis.asyncio`).
  - `backend/app/db/models.py` (tablas `guilds`, `guild_snapshots`, `audit_logs` con JSONB).
  - `backend/alembic.ini` y `backend/alembic/` con migración inicial.
  - `backend/app/bot/core/rate_guard.py` (implementación Redis con `TTL 600s` y tope de 2 ediciones de nombre/tópico por `channel_id`).
  - Integración en `backend/app/bot/client.py` del worker consumidor de Redis Streams (`visionbot:reconcile_jobs`) + publicación de progreso en Redis Pub/Sub.
  - `backend/app/bot/cogs/moderation.py` y `backend/app/bot/cogs/logs.py` (módulos dinámicos gobernados por `guilds.settings`).
- **QA & Auditoría (GPT 6.2 SOL):**
  - Tests de modelos/repositorios, migración Alembic, `test_rate_guard.py` (expiración TTL y omisión sin bloqueo), tests del worker de Redis Streams y de cogs dinámicos.
  - Auditoría de concurrencia, fugas de conexiones y manejo de `redis.RedisError`.
- **Criterio de éxito:** Snapshots y logs persisten en PostgreSQL; el reconciliador consume trabajos desde `visionbot:reconcile_jobs`, publica progreso en Pub/Sub y respeta el límite de renombrados en Redis.

---

### HITO 3: Plano de Control API (FastAPI + Zero-Trust + WebSockets)

**Estado de QA** · [Evaluación del Hito 3](QA-HITO-3.md).

- **Construcción (Neon):**
  - `backend/app/main.py` (lifespan async, CORS, middlewares, montaje de routers).
  - `backend/app/api/routes/auth.py` (intercambio OAuth2 Discord vía `aiohttp` + emisión/verificación JWT).
  - `backend/app/api/routes/guilds.py`:
    - `GET /guilds/{guild_id}/tree` (estructura actual validada).
    - `POST /guilds/{guild_id}/deploy` (validación *Zero-Trust* de permisos y jerarquía de roles, snapshot `pre_deploy` automático en Postgres, encolado en Redis Stream, respuesta `202 Accepted` con `job_id`).
    - `POST /guilds/{guild_id}/rollback/{snapshot_id}` (validación *Zero-Trust* y restauración vía reconciliación).
  - `backend/app/api/routes/ws.py` (WebSocket autenticado suscrito a Redis Pub/Sub para transmitir logs/progreso del DAG en tiempo real).
- **QA & Auditoría (GPT 6.2 SOL):**
  - Tests de API con `httpx.AsyncClient` (`test_auth.py`, `test_guilds_api.py`, `test_ws.py`).
  - **Auditoría de Seguridad Zero-Trust:** Intentos de escalada de privilegios (`actor_top_role <= target_role`), manipulación de payloads (`extra="forbid"`), validación de JWT en HTTP y WebSockets, prevención de IDOR entre `guild_id` y `snapshot_id`.
- **Criterio de éxito:** `POST /deploy` valida permisos/jerarquía, guarda backup `pre_deploy`, encola en Redis, devuelve `202 Accepted` con `job_id` y emite el progreso en vivo por WebSocket.

---

### HITO 4: Dashboard Web (Next.js 15) y Empaquetado de Producción

[Guía de arranque local en Windows](ARRANQUE.md)

**Estado de QA** · [Evaluación del Hito 4](QA-HITO-4.md).

- **Construcción (Neon):**
  - Proyecto Next.js 15 (App Router + TypeScript + Tailwind CSS) en `frontend/`.
  - Autenticación con Auth.js (Discord Provider) integrada con el JWT del backend FastAPI.
  - Selector de servidores administrables (`dashboard/`).
  - Editor visual interactivo Drag & Drop (`dashboard/[guildId]`) para categorías, canales, roles y permisos (`PermissionOverwrite`).
  - Panel de despliegue conectado al WebSocket de progreso en vivo + historial de snapshots con restauración en 1 clic (Rollback).
  - `backend/Dockerfile` y `frontend/Dockerfile` multi-stage listos para producción y actualizados en `docker-compose.yml`.
- **QA & Auditoría (GPT 6.2 SOL):**
  - Validación de tipos TypeScript (`tsc --noEmit`), lint (`eslint`), tests de componentes críticos y revisión de seguridad frontend (XSS, exposición de tokens, CSRF/OAuth).
  - Revisión de Dockerfiles (usuarios no-root, imágenes mínimas, sin secretos hardcodeados).
- **Criterio de éxito:** Flujo completo funcional desde el navegador hasta Discord con despliegue en tiempo real, auditoría y rollback en 1 clic.
