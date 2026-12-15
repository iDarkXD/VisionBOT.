"""Six-phase DAG reconciliation engine for declarative Discord guild management."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable, Iterator
from contextvars import ContextVar
from typing import Any, Protocol
from uuid import uuid4

import aiohttp
import discord

from app.schemas.structure import (
    CategorySchema,
    ChannelSchema,
    GuildTreeSchema,
    PermissionOverwriteSchema,
    ReconcileEventLevel,
    ReconcileEventSchema,
    ReconcileResultSchema,
    RoleSchema,
)

logger = logging.getLogger("visionbot.reconciler")

EventPublisher = Callable[[ReconcileEventSchema], Awaitable[None]]
ResourceMapCallback = Callable[[str, str, int], Awaitable[None]]
CreationIntentCallback = Callable[[str, str, dict[str, Any]], Awaitable[None]]
CreationClearCallback = Callable[[str, str], Awaitable[None]]


class CreationRecoveryPendingError(RuntimeError):
    """Raised when an in-flight creation intent cannot be verified without duplication risk."""


class _UncertainCreationTransportError(RuntimeError):
    """Wraps transport OSErrors during POST creations so discord.py cannot auto-retry them."""

    def __init__(self, original: BaseException) -> None:
        super().__init__(str(original))
        self.original = original


_SINGLE_ATTEMPT_CREATION_ACTIVE: ContextVar[bool] = ContextVar(
    "visionbot_single_attempt_creation",
    default=False,
)

_HTTP_SESSION_ATTRS: tuple[str, ...] = ("_HTTPClient__session", "_session", "session")


class _SingleAttemptRequestCM:
    """Async context manager that aborts discord.py retries on uncertain POST creation outcomes."""

    def __init__(self, inner_cm: Any, method: str) -> None:
        self._inner_cm = inner_cm
        self._method = method.upper()

    async def __aenter__(self) -> Any:
        if not _SINGLE_ATTEMPT_CREATION_ACTIVE.get() or self._method != "POST":
            return await self._inner_cm.__aenter__()

        try:
            response = await self._inner_cm.__aenter__()
        except OSError as exc:
            raise _UncertainCreationTransportError(exc) from exc

        status = getattr(response, "status", None)
        if isinstance(status, int) and status >= 500:
            data: Any = ""
            text_fn = getattr(response, "text", None)
            if callable(text_fn):
                try:
                    data = await text_fn()
                except (aiohttp.ClientError, OSError, UnicodeDecodeError, TypeError):
                    data = ""
            await self._inner_cm.__aexit__(None, None, None)
            raise discord.DiscordServerError(response, data)
        return response

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> Any:
        result = await self._inner_cm.__aexit__(exc_type, exc, tb)
        if (
            _SINGLE_ATTEMPT_CREATION_ACTIVE.get()
            and self._method == "POST"
            and exc is not None
            and isinstance(exc, OSError)
        ):
            raise _UncertainCreationTransportError(exc) from exc
        return result


class _SingleAttemptSessionProxy:
    """Transparent aiohttp.ClientSession proxy enforcing single-attempt POST creations."""

    def __init__(self, session: Any) -> None:
        object.__setattr__(self, "_session", session)

    def request(self, *args: Any, **kwargs: Any) -> Any:
        session = object.__getattribute__(self, "_session")
        inner_cm = session.request(*args, **kwargs)
        method = args[0] if args else kwargs.get("method", "")
        if not isinstance(method, str):
            return inner_cm
        return _SingleAttemptRequestCM(inner_cm, method)

    def __getattr__(self, name: str) -> Any:
        return getattr(object.__getattribute__(self, "_session"), name)

    def __setattr__(self, name: str, value: Any) -> None:
        setattr(object.__getattribute__(self, "_session"), name, value)


_CHANNEL_TYPE_CLASSES: dict[str, tuple[type[Any], ...]] = {
    "text": (discord.TextChannel,),
    "announcement": (discord.TextChannel,),
    "voice": (discord.VoiceChannel,),
    "stage": (discord.StageChannel,),
    "forum": (discord.ForumChannel,),
}

_DISCORD_CHANNEL_TYPE_MAP: dict[str, discord.ChannelType] = {
    "text": discord.ChannelType.text,
    "voice": discord.ChannelType.voice,
    "announcement": discord.ChannelType.news,
    "stage": discord.ChannelType.stage_voice,
    "forum": discord.ChannelType.forum,
}


class RateGuardProtocol(Protocol):
    """Protocol for channel rename/topic rate-limit tracking (Redis-backed in Hito 2)."""

    async def can_rename_channel(self, channel_id: int) -> bool:
        """Return True if the channel can safely be renamed/topic-edited."""
        ...

    async def record_channel_rename(self, channel_id: int) -> int:
        """Record a rename/topic edit and return the updated count within the window."""
        ...


class NoOpRateGuard:
    """Default rate guard used in local mode when Redis is not configured."""

    async def can_rename_channel(self, channel_id: int) -> bool:
        return True

    async def record_channel_rename(self, channel_id: int) -> int:
        return 0


_SYSTEM_CHANNEL_ATTRS: tuple[str, ...] = (
    "system_channel",
    "rules_channel",
    "public_updates_channel",
    "safety_alerts_channel",
    "afk_channel",
    "widget_channel",
)

_SYSTEM_CHANNEL_JSON_FIELDS: tuple[str, ...] = (
    "system_channel_id",
    "rules_channel_id",
    "public_updates_channel_id",
    "safety_alerts_channel_id",
    "afk_channel_id",
    "widget_channel_id",
)


class GuildReconciler:
    """Executes declarative GuildTreeSchema plans in strict 6-phase DAG order."""

    def __init__(
        self,
        *,
        rate_guard: RateGuardProtocol | None = None,
        event_publisher: EventPublisher | None = None,
        audit_reason: str = "VisionBOT declarative reconciliation",
    ) -> None:
        self._rate_guard: RateGuardProtocol = rate_guard or NoOpRateGuard()
        self._reserve_rename: Callable[[int], Awaitable[bool]] | None = getattr(
            self._rate_guard, "reserve_channel_rename", None
        )
        self._event_publisher = event_publisher
        self._audit_reason = audit_reason
        self._guild_semaphores: dict[int, asyncio.Semaphore] = {}

    @staticmethod
    def _ensure_single_attempt_http_guard(guild: discord.Guild) -> None:
        """Install the transparent single-attempt proxy on discord.py's HTTPClient session."""
        state = getattr(guild, "_state", None)
        http = getattr(state, "http", None)
        if http is None:
            return
        for attr in _HTTP_SESSION_ATTRS:
            session = getattr(http, attr, None)
            if session is None:
                continue
            if isinstance(session, _SingleAttemptSessionProxy):
                return
            if callable(getattr(session, "request", None)):
                setattr(http, attr, _SingleAttemptSessionProxy(session))
                return

    @contextlib.contextmanager
    def _single_attempt_creation(self, guild: discord.Guild) -> Iterator[None]:
        """Disable discord.py 5xx/OSError auto-retries for the enclosed POST creation call."""
        self._ensure_single_attempt_http_guard(guild)
        token = _SINGLE_ATTEMPT_CREATION_ACTIVE.set(True)
        try:
            yield
        finally:
            _SINGLE_ATTEMPT_CREATION_ACTIVE.reset(token)

    def _creation_reason(self, job_id: str, kind: str, temp_id: str | None) -> str:
        """Build an audit reason carrying a deterministic job/temp_id recovery marker."""
        if not temp_id:
            return self._audit_reason
        return f"{self._audit_reason} [job:{job_id} ref:{kind}:{temp_id}]"

    @staticmethod
    def _is_definitive_client_rejection(exc: BaseException) -> bool:
        """Return True when Discord definitively rejected a creation without applying it."""
        if isinstance(exc, (ValueError, discord.Forbidden)):
            return True
        if isinstance(exc, discord.HTTPException):
            return getattr(exc, "status", None) in (400, 403, 404)
        return False

    async def _recover_created_resource_id(
        self,
        guild: discord.Guild,
        *,
        job_id: str,
        kind: str,
        temp_id: str,
        channel_type: str | None = None,
    ) -> int | None:
        """Recover a verified resource ID from Discord's Audit Log (marker + bot attribution)."""
        audit_logs_fn = getattr(guild, "audit_logs", None)
        if not callable(audit_logs_fn):
            return None

        action = (
            discord.AuditLogAction.role_create
            if kind == "role"
            else discord.AuditLogAction.channel_create
        )
        marker = f"[job:{job_id} ref:{kind}:{temp_id}]"
        me = getattr(guild, "me", None)
        bot_id = getattr(me, "id", None)
        if not isinstance(bot_id, int):
            return None

        try:
            async for entry in audit_logs_fn(limit=25, action=action):
                reason = getattr(entry, "reason", None)
                if not isinstance(reason, str) or not reason.endswith(marker):
                    continue

                entry_user = getattr(entry, "user", None)
                raw_user_id = getattr(entry_user, "id", None)
                if not isinstance(raw_user_id, int):
                    raw_user_id = getattr(entry, "user_id", None)
                if raw_user_id != bot_id:
                    continue

                target = getattr(entry, "target", None)
                target_id = getattr(target, "id", None)
                if not isinstance(target_id, int):
                    continue
                if kind == "role":
                    if guild.get_role(target_id) is not None:
                        return target_id
                elif kind == "category":
                    if isinstance(guild.get_channel(target_id), discord.CategoryChannel):
                        return target_id
                else:
                    existing = guild.get_channel(target_id)
                    if existing is None or isinstance(existing, discord.CategoryChannel):
                        continue
                    if channel_type is not None and not self._matches_channel_type(
                        existing, channel_type
                    ):
                        continue
                    return target_id
        except (discord.Forbidden, discord.HTTPException, TypeError, AttributeError) as exc:
            logger.debug(
                "Audit log recovery unavailable for %s %s in guild %s: %s",
                kind,
                temp_id,
                guild.id,
                exc,
            )
        return None

    async def _collect_live_items(self, guild: discord.Guild, kind: str) -> list[Any] | None:
        """Fetch or read concrete live Discord resources for WAL baseline/diff recovery."""
        if kind == "role":
            fetch_fn = getattr(guild, "fetch_roles", None)
            if callable(fetch_fn):
                try:
                    fetched = await fetch_fn()
                    if isinstance(fetched, (list, tuple)):
                        return list(fetched)
                except (discord.Forbidden, discord.HTTPException, TypeError):
                    pass
            cached = getattr(guild, "roles", None)
            return list(cached) if isinstance(cached, (list, tuple)) else None

        fetch_fn = getattr(guild, "fetch_channels", None)
        if callable(fetch_fn):
            try:
                fetched = await fetch_fn()
                if isinstance(fetched, (list, tuple)):
                    if kind == "category":
                        return [c for c in fetched if isinstance(c, discord.CategoryChannel)]
                    return [c for c in fetched if not isinstance(c, discord.CategoryChannel)]
            except (discord.Forbidden, discord.HTTPException, TypeError):
                pass

        if kind == "category":
            cats = getattr(guild, "categories", None)
            if isinstance(cats, (list, tuple)):
                return list(cats)
        chans = getattr(guild, "channels", None)
        if isinstance(chans, (list, tuple)):
            if kind == "category":
                return [c for c in chans if isinstance(c, discord.CategoryChannel)]
            return [c for c in chans if not isinstance(c, discord.CategoryChannel)]
        return None

    @staticmethod
    def _matches_channel_type(channel: Any, expected_type: str) -> bool:
        """Check whether a live Discord channel matches the expected ChannelType."""
        ch_type = getattr(channel, "type", None)
        expected_enum = _DISCORD_CHANNEL_TYPE_MAP.get(expected_type)
        if isinstance(ch_type, discord.ChannelType) and expected_enum is not None:
            return ch_type == expected_enum
        classes = _CHANNEL_TYPE_CLASSES.get(expected_type)
        return isinstance(channel, classes) if classes is not None else True

    async def _recover_from_live_diff(
        self,
        guild: discord.Guild,
        *,
        kind: str,
        intent: dict[str, Any],
        name: str,
        claimed_ids: set[int],
        channel_type: str | None = None,
        category_id: int | None = None,
    ) -> int | None:
        """Recover a uniquely created resource by diffing live guild state against WAL baseline."""
        if not intent.get("baseline_known", False):
            return None
        items = await self._collect_live_items(guild, kind)
        if items is None:
            return None

        baseline_ids = {
            int(item_id)
            for item_id in intent.get("baseline_ids", [])
            if isinstance(item_id, int) or (isinstance(item_id, str) and item_id.isdigit())
        }
        matches: list[int] = []
        for item in items:
            item_id = getattr(item, "id", None)
            if not isinstance(item_id, int) or item_id in baseline_ids or item_id in claimed_ids:
                continue
            if getattr(item, "name", None) != name:
                continue
            if kind == "channel":
                if channel_type is not None and not self._matches_channel_type(item, channel_type):
                    continue
                if getattr(item, "category_id", None) != category_id:
                    continue
            matches.append(item_id)

        return matches[0] if len(matches) == 1 else None

    async def _build_creation_intent(
        self,
        guild: discord.Guild,
        *,
        kind: str,
        name: str,
        channel_type: str | None = None,
        category_id: int | None = None,
    ) -> dict[str, Any]:
        """Build a WAL creation intent capturing pre-existing resource IDs before mutation."""
        items = await self._collect_live_items(guild, kind)
        baseline_known = items is not None
        baseline_ids = (
            sorted(
                item_id for item in items if isinstance(item_id := getattr(item, "id", None), int)
            )
            if items is not None
            else []
        )
        intent: dict[str, Any] = {
            "baseline_known": baseline_known,
            "baseline_ids": baseline_ids,
            "name": name,
        }
        if channel_type is not None:
            intent["type"] = channel_type
        if category_id is not None:
            intent["category_id"] = category_id
        return intent

    async def _fetch_live_protected_channel_ids(self, guild: discord.Guild) -> set[int] | None:
        """Collect current Discord system channel IDs directly before executing Phase 6 purge."""
        protected: set[int] = set()
        for attr in _SYSTEM_CHANNEL_ATTRS:
            ch = getattr(guild, attr, None)
            ch_id = getattr(ch, "id", None)
            if isinstance(ch_id, int):
                protected.add(ch_id)
        for field in _SYSTEM_CHANNEL_JSON_FIELDS:
            raw_id = getattr(guild, field, None)
            if isinstance(raw_id, int):
                protected.add(raw_id)

        state = getattr(guild, "_state", None)
        http = getattr(state, "http", None)
        get_guild_fn = getattr(http, "get_guild", None)
        if not callable(get_guild_fn):
            return None
        try:
            raw_guild = await get_guild_fn(guild.id)
        except discord.HTTPException as exc:
            logger.warning(
                "Could not refresh live guild system channels for %s before purge: %s",
                guild.id,
                exc,
            )
            return None
        if not isinstance(raw_guild, dict):
            return None
        for field in _SYSTEM_CHANNEL_JSON_FIELDS:
            val = raw_guild.get(field)
            if val is not None and str(val).isdigit():
                protected.add(int(val))

        return protected

    def _get_semaphore(self, guild_id: int) -> asyncio.Semaphore:
        """Return the per-guild asyncio.Semaphore(2) concurrency limiter."""
        semaphore = self._guild_semaphores.get(guild_id)
        if semaphore is None:
            semaphore = asyncio.Semaphore(2)
            self._guild_semaphores[guild_id] = semaphore
        return semaphore

    async def _emit(
        self,
        *,
        job_id: str,
        guild_id: int,
        phase: int,
        level: ReconcileEventLevel,
        message: str,
        result: ReconcileResultSchema | None = None,
    ) -> None:
        """Log structured event, record warning/error in result, and publish to subscribers."""
        event = ReconcileEventSchema(
            job_id=job_id,
            guild_id=guild_id,
            phase=phase,
            level=level,
            message=message[:500],
        )
        log_extra = {"job_id": job_id, "guild_id": guild_id, "phase": phase}
        if level == "error":
            logger.error(message, extra=log_extra)
            if result is not None:
                result.errors.append(message)
        elif level == "warning":
            logger.warning(message, extra=log_extra)
            if result is not None:
                result.warnings.append(message)
        else:
            logger.info(message, extra=log_extra)

        if self._event_publisher is not None:
            await self._event_publisher(event)

    def _can_manage_role(
        self,
        guild: discord.Guild,
        target_role: discord.Role,
        actor: discord.Member | None,
    ) -> tuple[bool, str | None]:
        """Enforce Zero-Trust role hierarchy: bot and actor must strictly outrank target_role."""
        if target_role.is_default():
            return True, None

        me = guild.me
        if me is None:
            return False, "Bot member reference is unavailable in guild."

        if me.top_role <= target_role:
            return (
                False,
                f"Hierarchy violation: bot top role '{me.top_role.name}' does not outrank "
                f"target role '{target_role.name}'.",
            )

        if actor is not None and actor.id != guild.owner_id and actor.top_role <= target_role:
            return (
                False,
                f"Zero-Trust hierarchy violation: actor '{actor.id}' top role "
                f"'{actor.top_role.name}' does not outrank target role '{target_role.name}'.",
            )

        return True, None

    def _resolve_overwrites(
        self,
        guild: discord.Guild,
        schemas: list[PermissionOverwriteSchema],
        role_id_map: dict[str, int],
        created_roles: dict[int, discord.Role],
    ) -> dict[discord.Role | discord.Member | discord.Object, discord.PermissionOverwrite]:
        """Resolve declarative overwrites (including role temp_ids) into Discord objects."""
        resolved: dict[
            discord.Role | discord.Member | discord.Object, discord.PermissionOverwrite
        ] = {}
        for item in schemas:
            target: discord.Role | discord.Member | discord.Object | None = None
            if item.target_type == "role":
                resolved_id = (
                    role_id_map.get(item.target_temp_id)
                    if item.target_temp_id is not None
                    else item.target_id
                )
                if resolved_id is not None:
                    target = guild.get_role(resolved_id) or created_roles.get(resolved_id)
            elif item.target_id is not None:
                target = guild.get_member(item.target_id) or discord.Object(
                    item.target_id, type=discord.Member
                )

            if target is None:
                raise ValueError(f"Cannot resolve role {item.target_temp_id or item.target_id}.")

            resolved[target] = discord.PermissionOverwrite.from_pair(
                discord.Permissions(item.allow),
                discord.Permissions(item.deny),
            )
        return resolved

    @staticmethod
    def _overwrites_signature(
        overwrites: dict[Any, discord.PermissionOverwrite],
    ) -> dict[tuple[str, int], tuple[int, int]]:
        """Produce a normalized comparable signature of channel/category overwrites."""
        signature: dict[tuple[str, int], tuple[int, int]] = {}
        for target, overwrite in overwrites.items():
            allow, deny = overwrite.pair()
            if allow.value == 0 and deny.value == 0:
                continue
            is_role = isinstance(target, discord.Role) or (
                isinstance(target, discord.Object) and target.type is discord.Role
            )
            target_kind = "role" if is_role else "member"
            signature[(target_kind, target.id)] = (allow.value, deny.value)
        return signature

    async def reconcile(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        *,
        actor: discord.Member | None = None,
        job_id: str | None = None,
        initial_role_id_map: dict[str, int] | None = None,
        initial_category_id_map: dict[str, int] | None = None,
        initial_channel_id_map: dict[str, int] | None = None,
        on_resource_mapped: ResourceMapCallback | None = None,
        pending_creation_intents: dict[tuple[str, str], dict[str, Any]] | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> ReconcileResultSchema:
        """Execute the 6-phase DAG reconciliation plan on the target guild."""
        resolved_job_id = job_id or uuid4().hex
        intents = dict(pending_creation_intents or {})
        result = ReconcileResultSchema(
            job_id=resolved_job_id,
            guild_id=guild.id,
            success=True,
            role_id_map=dict(initial_role_id_map or {}),
            category_id_map=dict(initial_category_id_map or {}),
            channel_id_map=dict(initial_channel_id_map or {}),
        )

        if plan.guild_id != guild.id:
            await self._emit(
                job_id=resolved_job_id,
                guild_id=guild.id,
                phase=0,
                level="error",
                message=(
                    f"Plan guild_id ({plan.guild_id}) does not match target guild ({guild.id})."
                ),
                result=result,
            )
            result.success = False
            return result

        semaphore = self._get_semaphore(guild.id)

        await self._emit(
            job_id=resolved_job_id,
            guild_id=guild.id,
            phase=0,
            level="info",
            message=f"Starting 6-phase DAG reconciliation for guild '{guild.name}' ({guild.id}).",
            result=result,
        )

        created_roles: dict[int, discord.Role] = {}
        await self._phase_1_roles(
            guild,
            plan,
            actor,
            semaphore,
            resolved_job_id,
            result,
            created_roles,
            on_resource_mapped,
            intents,
            on_creation_intent,
            on_creation_aborted,
        )
        await self._phase_2_role_positions(
            guild, plan, actor, semaphore, resolved_job_id, result, created_roles
        )
        await self._phase_3_categories(
            guild,
            plan,
            semaphore,
            resolved_job_id,
            result,
            created_roles,
            on_resource_mapped,
            intents,
            on_creation_intent,
            on_creation_aborted,
        )
        await self._phase_4_channels(
            guild,
            plan,
            semaphore,
            resolved_job_id,
            result,
            created_roles,
            on_resource_mapped,
            intents,
            on_creation_intent,
            on_creation_aborted,
        )
        await self._phase_5_channel_positions(guild, plan, semaphore, resolved_job_id, result)
        if not result.errors:
            await self._phase_6_safe_purge(guild, plan, actor, semaphore, resolved_job_id, result)

        result.success = len(result.errors) == 0
        await self._emit(
            job_id=resolved_job_id,
            guild_id=guild.id,
            phase=6,
            level="success" if result.success else "warning",
            message=(
                f"Reconciliation finished (success={result.success}): "
                f"roles +{result.roles_created}/~{result.roles_updated}"
                f"/-{result.roles_deleted}, "
                f"categories +{result.categories_created}/~{result.categories_updated}"
                f"/-{result.categories_deleted}, "
                f"channels +{result.channels_created}/~{result.channels_updated}"
                f"/-{result.channels_deleted}."
            ),
            result=result,
        )
        return result

    async def _phase_1_roles(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        actor: discord.Member | None,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        pending_intents: dict[tuple[str, str], dict[str, Any]] | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Phase 1: Create new roles (mapping temp_id -> real ID) and update existing roles."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=1,
            level="info",
            message="Phase 1: Reconciling roles (create & update).",
            result=result,
        )

        for role_spec in plan.roles:
            if role_spec.delete:
                continue

            resolved_spec = role_spec
            if (
                resolved_spec.id is None
                and resolved_spec.temp_id is not None
                and resolved_spec.temp_id in result.role_id_map
            ):
                mapped_id = result.role_id_map[resolved_spec.temp_id]
                resolved_spec = resolved_spec.model_copy(update={"id": mapped_id})

            if actor is not None:
                actor_permissions = actor.guild_permissions
                existing = (
                    guild.get_role(resolved_spec.id) if resolved_spec.id is not None else None
                )
                current_permissions = existing.permissions.value if existing is not None else 0
                granted = resolved_spec.permissions & ~current_permissions
                if not actor_permissions.administrator and granted & ~actor_permissions.value:
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=1,
                        level="error",
                        message=(
                            f"Actor cannot grant the requested permissions for "
                            f"'{resolved_spec.name}'."
                        ),
                        result=result,
                    )
                    continue

            if resolved_spec.id is None and resolved_spec.temp_id is not None:
                recovered_id = await self._recover_created_resource_id(
                    guild,
                    job_id=job_id,
                    kind="role",
                    temp_id=resolved_spec.temp_id,
                )
                intent = (pending_intents or {}).get(("role", resolved_spec.temp_id))
                if recovered_id is not None:
                    result.role_id_map[resolved_spec.temp_id] = recovered_id
                    if on_resource_mapped is not None:
                        await on_resource_mapped("role", resolved_spec.temp_id, recovered_id)
                    if pending_intents is not None:
                        pending_intents.pop(("role", resolved_spec.temp_id), None)
                    resolved_spec = resolved_spec.model_copy(update={"id": recovered_id})
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=1,
                        level="info",
                        message=(
                            f"Recovered previously created role '{resolved_spec.name}' "
                            f"(id={recovered_id}, temp_id={resolved_spec.temp_id})."
                        ),
                        result=result,
                    )
                elif intent is not None:
                    candidate_id = await self._recover_from_live_diff(
                        guild,
                        kind="role",
                        intent=intent,
                        name=resolved_spec.name,
                        claimed_ids=set(result.role_id_map.values()),
                    )
                    candidate_note = (
                        f" (unverified inventory candidate id={candidate_id} not adopted)"
                        if candidate_id is not None
                        else ""
                    )
                    message = (
                        f"Pending creation intent for role '{resolved_spec.name}' "
                        f"(job_id={job_id}, temp_id={resolved_spec.temp_id}) could not be "
                        f"verified in Audit Log{candidate_note}; deferring retry."
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=1,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message)

            if resolved_spec.id is None:
                await self._create_role(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
                    on_creation_intent,
                    on_creation_aborted,
                )
            else:
                if resolved_spec.temp_id is not None:
                    result.role_id_map[resolved_spec.temp_id] = resolved_spec.id
                await self._update_role(guild, resolved_spec, actor, semaphore, job_id, result)

    async def _create_role(
        self,
        guild: discord.Guild,
        spec: RoleSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Create a single new role and record its temp_id -> real id mapping."""
        intent_recorded = False
        try:
            if spec.temp_id is not None and on_creation_intent is not None:
                intent = await self._build_creation_intent(guild, kind="role", name=spec.name)
                await on_creation_intent("role", spec.temp_id, intent)
                intent_recorded = True
            async with semaphore:
                with self._single_attempt_creation(guild):
                    created = await guild.create_role(
                        name=spec.name,
                        permissions=discord.Permissions(spec.permissions),
                        colour=discord.Colour(spec.color),
                        hoist=spec.hoist,
                        mentionable=spec.mentionable,
                        reason=self._creation_reason(job_id, "role", spec.temp_id),
                    )
            created_roles[created.id] = created
            if spec.temp_id is not None:
                result.role_id_map[spec.temp_id] = created.id
                if on_resource_mapped is not None:
                    await on_resource_mapped("role", spec.temp_id, created.id)
            result.roles_created += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="info",
                message=f"Created role '{created.name}' (id={created.id}, temp_id={spec.temp_id}).",
                result=result,
            )
        except (
            discord.Forbidden,
            discord.HTTPException,
            _UncertainCreationTransportError,
            aiohttp.ClientError,
            TimeoutError,
            OSError,
        ) as exc:
            cause = exc.original if isinstance(exc, _UncertainCreationTransportError) else exc
            if intent_recorded and spec.temp_id is not None:
                if self._is_definitive_client_rejection(cause):
                    if on_creation_aborted is not None:
                        await on_creation_aborted("role", spec.temp_id)
                else:
                    message = (
                        f"Uncertain creation outcome for role '{spec.name}' "
                        f"(job_id={job_id}, temp_id={spec.temp_id}): {cause}"
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=1,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message) from cause
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="error",
                message=f"Failed to create role '{spec.name}': {cause}",
                result=result,
            )

    async def _update_role(
        self,
        guild: discord.Guild,
        spec: RoleSchema,
        actor: discord.Member | None,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
    ) -> None:
        """Idempotently update an existing role after verifying Zero-Trust role hierarchy."""
        assert spec.id is not None
        existing = guild.get_role(spec.id)
        if existing is None:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="error",
                message=f"Role id={spec.id} ('{spec.name}') not found in guild; skipping update.",
                result=result,
            )
            return

        if existing.managed:
            return

        allowed, denial_reason = self._can_manage_role(guild, existing, actor)
        if not allowed:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="warning",
                message=denial_reason or f"Cannot manage role '{existing.name}'.",
                result=result,
            )
            return

        changes: dict[str, Any] = {}
        if existing.permissions.value != spec.permissions:
            changes["permissions"] = discord.Permissions(spec.permissions)

        if not existing.is_default():
            if existing.name != spec.name:
                changes["name"] = spec.name
            if existing.color.value != spec.color:
                changes["colour"] = discord.Colour(spec.color)
            if existing.hoist != spec.hoist:
                changes["hoist"] = spec.hoist
            if existing.mentionable != spec.mentionable:
                changes["mentionable"] = spec.mentionable

        if not changes:
            return

        try:
            async with semaphore:
                await existing.edit(**changes, reason=self._audit_reason)
            result.roles_updated += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="info",
                message=(
                    f"Updated role '{existing.name}' (id={existing.id}, fields={sorted(changes)})."
                ),
                result=result,
            )
        except (discord.Forbidden, discord.HTTPException) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="error",
                message=f"Failed to update role '{existing.name}' (id={existing.id}): {exc}",
                result=result,
            )

    async def _phase_2_role_positions(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        actor: discord.Member | None,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
    ) -> None:
        """Phase 2: Reorder role hierarchy in bulk via guild.edit_role_positions()."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=2,
            level="info",
            message="Phase 2: Reconciling role hierarchy positions.",
            result=result,
        )

        positions_payload: dict[discord.abc.Snowflake, int] = {}
        has_diff = False

        for spec in plan.roles:
            if spec.delete or spec.is_default or spec.position <= 0:
                continue

            role_id = (
                result.role_id_map.get(spec.temp_id)
                if spec.id is None and spec.temp_id is not None
                else spec.id
            )
            if role_id is None:
                continue

            role = guild.get_role(role_id) or created_roles.get(role_id)
            if role is None or role.is_default() or role.managed:
                continue

            allowed, _ = self._can_manage_role(guild, role, actor)
            if not allowed:
                continue

            bot_member = guild.me
            if bot_member is None or spec.position >= bot_member.top_role.position:
                continue
            if (
                actor is not None
                and actor.id != guild.owner_id
                and spec.position >= actor.top_role.position
            ):
                continue

            positions_payload[role] = spec.position
            if role.position != spec.position:
                has_diff = True

        if not positions_payload or not has_diff:
            return

        try:
            async with semaphore:
                await guild.edit_role_positions(
                    positions=positions_payload,
                    reason=self._audit_reason,
                )
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=2,
                level="info",
                message=f"Updated positions for {len(positions_payload)} roles.",
                result=result,
            )
        except (discord.Forbidden, discord.HTTPException) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=2,
                level="error",
                message=f"Failed to update role positions: {exc}",
                result=result,
            )

    async def _phase_3_categories(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        pending_intents: dict[tuple[str, str], dict[str, Any]] | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Phase 3: Create new categories and idempotently update existing categories."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=3,
            level="info",
            message="Phase 3: Reconciling categories.",
            result=result,
        )

        for cat_spec in plan.categories:
            if cat_spec.delete:
                continue

            resolved_spec = cat_spec
            if (
                resolved_spec.id is None
                and resolved_spec.temp_id is not None
                and resolved_spec.temp_id in result.category_id_map
            ):
                mapped_id = result.category_id_map[resolved_spec.temp_id]
                resolved_spec = resolved_spec.model_copy(update={"id": mapped_id})

            if resolved_spec.id is None and resolved_spec.temp_id is not None:
                recovered_id = await self._recover_created_resource_id(
                    guild,
                    job_id=job_id,
                    kind="category",
                    temp_id=resolved_spec.temp_id,
                )
                intent = (pending_intents or {}).get(("category", resolved_spec.temp_id))
                if recovered_id is not None:
                    result.category_id_map[resolved_spec.temp_id] = recovered_id
                    if on_resource_mapped is not None:
                        await on_resource_mapped("category", resolved_spec.temp_id, recovered_id)
                    if pending_intents is not None:
                        pending_intents.pop(("category", resolved_spec.temp_id), None)
                    resolved_spec = resolved_spec.model_copy(update={"id": recovered_id})
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=3,
                        level="info",
                        message=(
                            f"Recovered previously created category '{resolved_spec.name}' "
                            f"(id={recovered_id}, temp_id={resolved_spec.temp_id})."
                        ),
                        result=result,
                    )
                elif intent is not None:
                    candidate_id = await self._recover_from_live_diff(
                        guild,
                        kind="category",
                        intent=intent,
                        name=resolved_spec.name,
                        claimed_ids=set(result.category_id_map.values()),
                    )
                    candidate_note = (
                        f" (unverified inventory candidate id={candidate_id} not adopted)"
                        if candidate_id is not None
                        else ""
                    )
                    message = (
                        f"Pending creation intent for category '{resolved_spec.name}' "
                        f"(job_id={job_id}, temp_id={resolved_spec.temp_id}) could not be "
                        f"verified in Audit Log{candidate_note}; deferring retry."
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=3,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message)

            if resolved_spec.id is None:
                await self._create_category(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
                    on_creation_intent,
                    on_creation_aborted,
                )
            else:
                if resolved_spec.temp_id is not None:
                    result.category_id_map[resolved_spec.temp_id] = resolved_spec.id
                await self._update_category(
                    guild, resolved_spec, semaphore, job_id, result, created_roles
                )

    async def _create_category(
        self,
        guild: discord.Guild,
        spec: CategorySchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Create a new Discord category with resolved role overwrites."""
        intent_recorded = False
        try:
            overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            if spec.temp_id is not None and on_creation_intent is not None:
                intent = await self._build_creation_intent(guild, kind="category", name=spec.name)
                await on_creation_intent("category", spec.temp_id, intent)
                intent_recorded = True
            async with semaphore:
                with self._single_attempt_creation(guild):
                    created = await guild.create_category(
                        name=spec.name,
                        overwrites=overwrites,
                        reason=self._creation_reason(job_id, "category", spec.temp_id),
                    )
            if spec.temp_id is not None:
                result.category_id_map[spec.temp_id] = created.id
                if on_resource_mapped is not None:
                    await on_resource_mapped("category", spec.temp_id, created.id)
            result.categories_created += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="info",
                message=(
                    f"Created category '{created.name}' (id={created.id}, temp_id={spec.temp_id})."
                ),
                result=result,
            )
        except (
            discord.HTTPException,
            ValueError,
            _UncertainCreationTransportError,
            aiohttp.ClientError,
            TimeoutError,
            OSError,
        ) as exc:
            cause = exc.original if isinstance(exc, _UncertainCreationTransportError) else exc
            if intent_recorded and spec.temp_id is not None:
                if self._is_definitive_client_rejection(cause):
                    if on_creation_aborted is not None:
                        await on_creation_aborted("category", spec.temp_id)
                else:
                    message = (
                        f"Uncertain creation outcome for category '{spec.name}' "
                        f"(job_id={job_id}, temp_id={spec.temp_id}): {cause}"
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=3,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message) from cause
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="error",
                message=f"Failed to create category '{spec.name}': {cause}",
                result=result,
            )

    async def _update_category(
        self,
        guild: discord.Guild,
        spec: CategorySchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
    ) -> None:
        """Idempotently update an existing category, honoring the channel rename RateGuard."""
        assert spec.id is not None
        existing = guild.get_channel(spec.id)
        if not isinstance(existing, discord.CategoryChannel):
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="error",
                message=f"Category id={spec.id} ('{spec.name}') not found; skipping update.",
                result=result,
            )
            return

        changes: dict[str, Any] = {}
        renamed = False

        if existing.name != spec.name:
            can_rename = self._reserve_rename or self._rate_guard.can_rename_channel
            if await can_rename(existing.id):
                changes["name"] = spec.name
                renamed = True
            else:
                result.skipped_rate_limited += 1
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=3,
                    level="warning",
                    message=(
                        f"RateGuard skipped renaming category id={existing.id} "
                        f"('{existing.name}' -> '{spec.name}'); continuing."
                    ),
                    result=result,
                )

        try:
            desired_overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            if self._overwrites_signature(existing.overwrites) != self._overwrites_signature(
                desired_overwrites
            ):
                changes["overwrites"] = desired_overwrites
            if not changes:
                return
            async with semaphore:
                await existing.edit(**changes, reason=self._audit_reason)
            if renamed and self._reserve_rename is None:
                await self._rate_guard.record_channel_rename(existing.id)
            result.categories_updated += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="info",
                message=(
                    f"Updated category '{existing.name}' "
                    f"(id={existing.id}, fields={sorted(changes)})."
                ),
                result=result,
            )
        except (discord.HTTPException, ValueError) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="error",
                message=f"Failed to update category '{existing.name}' (id={existing.id}): {exc}",
                result=result,
            )

    async def _phase_4_channels(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        pending_intents: dict[tuple[str, str], dict[str, Any]] | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Phase 4: Create/update channels and apply resolved PermissionOverwrites."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=4,
            level="info",
            message="Phase 4: Reconciling channels and permission overwrites.",
            result=result,
        )

        for chan_spec in plan.channels:
            if chan_spec.delete:
                continue

            resolved_spec = chan_spec
            if (
                resolved_spec.id is None
                and resolved_spec.temp_id is not None
                and resolved_spec.temp_id in result.channel_id_map
            ):
                mapped_id = result.channel_id_map[resolved_spec.temp_id]
                resolved_spec = resolved_spec.model_copy(update={"id": mapped_id})

            if resolved_spec.id is None and resolved_spec.temp_id is not None:
                recovered_id = await self._recover_created_resource_id(
                    guild,
                    job_id=job_id,
                    kind="channel",
                    temp_id=resolved_spec.temp_id,
                    channel_type=resolved_spec.type,
                )
                intent = (pending_intents or {}).get(("channel", resolved_spec.temp_id))
                if recovered_id is not None:
                    result.channel_id_map[resolved_spec.temp_id] = recovered_id
                    if on_resource_mapped is not None:
                        await on_resource_mapped("channel", resolved_spec.temp_id, recovered_id)
                    if pending_intents is not None:
                        pending_intents.pop(("channel", resolved_spec.temp_id), None)
                    resolved_spec = resolved_spec.model_copy(update={"id": recovered_id})
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=4,
                        level="info",
                        message=(
                            f"Recovered previously created channel '{resolved_spec.name}' "
                            f"(id={recovered_id}, temp_id={resolved_spec.temp_id})."
                        ),
                        result=result,
                    )
                elif intent is not None:
                    expected_cat_id = (
                        result.category_id_map.get(resolved_spec.category_temp_id)
                        if resolved_spec.category_temp_id is not None
                        else resolved_spec.category_id
                    )
                    candidate_id = await self._recover_from_live_diff(
                        guild,
                        kind="channel",
                        intent=intent,
                        name=resolved_spec.name,
                        claimed_ids=set(result.channel_id_map.values()),
                        channel_type=resolved_spec.type,
                        category_id=expected_cat_id,
                    )
                    candidate_note = (
                        f" (unverified inventory candidate id={candidate_id} not adopted)"
                        if candidate_id is not None
                        else ""
                    )
                    message = (
                        f"Pending creation intent for channel '{resolved_spec.name}' "
                        f"(job_id={job_id}, temp_id={resolved_spec.temp_id}) could not be "
                        f"verified in Audit Log{candidate_note}; deferring retry."
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=4,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message)

            if resolved_spec.id is None:
                await self._create_channel(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
                    on_creation_intent,
                    on_creation_aborted,
                )
            else:
                if resolved_spec.temp_id is not None:
                    result.channel_id_map[resolved_spec.temp_id] = resolved_spec.id
                await self._update_channel(
                    guild, resolved_spec, semaphore, job_id, result, created_roles
                )

    def _resolve_category(
        self,
        guild: discord.Guild,
        spec: ChannelSchema,
        category_id_map: dict[str, int],
    ) -> discord.CategoryChannel | None:
        """Resolve parent category by real ID or newly created category_temp_id."""
        cat_id = (
            category_id_map.get(spec.category_temp_id)
            if spec.category_temp_id is not None
            else spec.category_id
        )
        if cat_id is None:
            if spec.category_temp_id is None:
                return None
            raise ValueError(f"Cannot resolve category {spec.category_temp_id}.")
        channel = guild.get_channel(cat_id)
        if not isinstance(channel, discord.CategoryChannel):
            raise ValueError(f"Cannot resolve category {cat_id}.")
        return channel

    async def _create_channel(
        self,
        guild: discord.Guild,
        spec: ChannelSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
        on_resource_mapped: ResourceMapCallback | None = None,
        on_creation_intent: CreationIntentCallback | None = None,
        on_creation_aborted: CreationClearCallback | None = None,
    ) -> None:
        """Create a new channel of the specified type with resolved category and overwrites."""
        intent_recorded = False
        try:
            category = self._resolve_category(guild, spec, result.category_id_map)
            overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            if spec.temp_id is not None and on_creation_intent is not None:
                intent = await self._build_creation_intent(
                    guild,
                    kind="channel",
                    name=spec.name,
                    channel_type=spec.type,
                    category_id=category.id if category is not None else None,
                )
                await on_creation_intent("channel", spec.temp_id, intent)
                intent_recorded = True
            creation_reason = self._creation_reason(job_id, "channel", spec.temp_id)
            async with semaphore:
                with self._single_attempt_creation(guild):
                    if spec.type in ("text", "announcement"):
                        created: discord.abc.GuildChannel = await guild.create_text_channel(
                            name=spec.name,
                            category=category,
                            overwrites=overwrites,
                            topic=spec.topic,
                            nsfw=spec.nsfw,
                            slowmode_delay=spec.slowmode_delay,
                            news=(spec.type == "announcement"),
                            reason=creation_reason,
                        )
                    elif spec.type == "voice":
                        voice_kwargs: dict[str, Any] = {
                            "name": spec.name,
                            "category": category,
                            "overwrites": overwrites,
                            "nsfw": spec.nsfw,
                            "reason": creation_reason,
                        }
                        if spec.bitrate is not None:
                            voice_kwargs["bitrate"] = spec.bitrate
                        if spec.user_limit is not None:
                            voice_kwargs["user_limit"] = spec.user_limit
                        created = await guild.create_voice_channel(**voice_kwargs)
                    elif spec.type == "stage":
                        stage_kwargs: dict[str, Any] = {
                            "name": spec.name,
                            "category": category,
                            "overwrites": overwrites,
                            "reason": creation_reason,
                        }
                        if spec.bitrate is not None:
                            stage_kwargs["bitrate"] = spec.bitrate
                        if spec.user_limit is not None:
                            stage_kwargs["user_limit"] = spec.user_limit
                        created = await guild.create_stage_channel(**stage_kwargs)
                    else:
                        created = await guild.create_forum(
                            name=spec.name,
                            category=category,
                            overwrites=overwrites,
                            topic=spec.topic,
                            nsfw=spec.nsfw,
                            slowmode_delay=spec.slowmode_delay,
                            reason=creation_reason,
                        )

            if spec.temp_id is not None:
                result.channel_id_map[spec.temp_id] = created.id
                if on_resource_mapped is not None:
                    await on_resource_mapped("channel", spec.temp_id, created.id)
            result.channels_created += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="info",
                message=(
                    f"Created {spec.type} channel '{created.name}' "
                    f"(id={created.id}, temp_id={spec.temp_id})."
                ),
                result=result,
            )
        except (
            discord.HTTPException,
            ValueError,
            _UncertainCreationTransportError,
            aiohttp.ClientError,
            TimeoutError,
            OSError,
        ) as exc:
            cause = exc.original if isinstance(exc, _UncertainCreationTransportError) else exc
            if intent_recorded and spec.temp_id is not None:
                if self._is_definitive_client_rejection(cause):
                    if on_creation_aborted is not None:
                        await on_creation_aborted("channel", spec.temp_id)
                else:
                    message = (
                        f"Uncertain creation outcome for channel '{spec.name}' "
                        f"(job_id={job_id}, temp_id={spec.temp_id}): {cause}"
                    )
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=4,
                        level="warning",
                        message=message,
                        result=result,
                    )
                    raise CreationRecoveryPendingError(message) from cause
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="error",
                message=f"Failed to create channel '{spec.name}': {cause}",
                result=result,
            )

    async def _update_channel(
        self,
        guild: discord.Guild,
        spec: ChannelSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
        created_roles: dict[int, discord.Role],
    ) -> None:
        """Idempotently update an existing channel, guarding name/topic edits via RateGuard."""
        assert spec.id is not None
        existing = guild.get_channel(spec.id)
        if existing is None or isinstance(existing, discord.CategoryChannel):
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="error",
                message=f"Channel id={spec.id} ('{spec.name}') not found; skipping update.",
                result=result,
            )
            return

        changes: dict[str, Any] = {}
        rename_or_topic_changed = False

        name_diff = existing.name != spec.name
        current_topic: str | None = getattr(existing, "topic", None)
        topic_supported = spec.type in ("text", "announcement", "forum")
        topic_diff = topic_supported and current_topic != spec.topic

        if name_diff or topic_diff:
            can_rename = self._reserve_rename or self._rate_guard.can_rename_channel
            if await can_rename(existing.id):
                if name_diff:
                    changes["name"] = spec.name
                if topic_diff:
                    changes["topic"] = spec.topic
                rename_or_topic_changed = True
            else:
                result.skipped_rate_limited += 1
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=4,
                    level="warning",
                    message=(
                        f"RateGuard skipped name/topic edit for channel id={existing.id} "
                        f"('{existing.name}'); applying remaining changes."
                    ),
                    result=result,
                )

        if hasattr(existing, "nsfw") and bool(getattr(existing, "nsfw", False)) != spec.nsfw:
            changes["nsfw"] = spec.nsfw

        if (
            spec.type in ("text", "announcement", "forum")
            and int(getattr(existing, "slowmode_delay", 0) or 0) != spec.slowmode_delay
        ):
            changes["slowmode_delay"] = spec.slowmode_delay

        if spec.type in ("voice", "stage"):
            if spec.bitrate is not None and getattr(existing, "bitrate", None) != spec.bitrate:
                changes["bitrate"] = spec.bitrate
            if (
                spec.user_limit is not None
                and getattr(existing, "user_limit", None) != spec.user_limit
            ):
                changes["user_limit"] = spec.user_limit

        try:
            desired_category = self._resolve_category(guild, spec, result.category_id_map)
            desired_category_id = desired_category.id if desired_category is not None else None
            if existing.category_id != desired_category_id:
                changes["category"] = desired_category

            desired_overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            if self._overwrites_signature(existing.overwrites) != self._overwrites_signature(
                desired_overwrites
            ):
                changes["overwrites"] = desired_overwrites
            if not changes:
                return
            async with semaphore:
                await existing.edit(**changes, reason=self._audit_reason)
            if rename_or_topic_changed and self._reserve_rename is None:
                await self._rate_guard.record_channel_rename(existing.id)
            result.channels_updated += 1
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="info",
                message=(
                    f"Updated channel '{existing.name}' "
                    f"(id={existing.id}, fields={sorted(changes)})."
                ),
                result=result,
            )
        except (discord.HTTPException, ValueError) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="error",
                message=f"Failed to update channel '{existing.name}' (id={existing.id}): {exc}",
                result=result,
            )

    async def _phase_5_channel_positions(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
    ) -> None:
        """Phase 5: Reorder category and channel positions in bulk."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=5,
            level="info",
            message="Phase 5: Reconciling category and channel positions.",
            result=result,
        )

        bulk_payload: list[dict[str, Any]] = []
        fallback_edits: list[tuple[discord.abc.GuildChannel, int]] = []

        for cat_spec in plan.categories:
            if cat_spec.delete:
                continue
            cat_id = (
                result.category_id_map.get(cat_spec.temp_id)
                if cat_spec.id is None and cat_spec.temp_id is not None
                else cat_spec.id
            )
            if cat_id is None:
                continue
            existing = guild.get_channel(cat_id)
            if (
                isinstance(existing, discord.CategoryChannel)
                and existing.position != cat_spec.position
            ):
                bulk_payload.append({"id": cat_id, "position": cat_spec.position})
                fallback_edits.append((existing, cat_spec.position))

        for chan_spec in plan.channels:
            if chan_spec.delete:
                continue
            chan_id = (
                result.channel_id_map.get(chan_spec.temp_id)
                if chan_spec.id is None and chan_spec.temp_id is not None
                else chan_spec.id
            )
            if chan_id is None:
                continue
            existing = guild.get_channel(chan_id)
            if (
                existing is not None
                and not isinstance(existing, discord.CategoryChannel)
                and existing.position != chan_spec.position
            ):
                bulk_payload.append({"id": chan_id, "position": chan_spec.position})
                fallback_edits.append((existing, chan_spec.position))

        if not bulk_payload:
            return

        state = getattr(guild, "_state", None)
        http = getattr(state, "http", None)
        bulk_fn = getattr(http, "bulk_channel_update", None)

        try:
            if callable(bulk_fn):
                async with semaphore:
                    await bulk_fn(guild.id, bulk_payload, reason=self._audit_reason)
            else:
                for channel, position in fallback_edits:
                    async with semaphore:
                        await channel.edit(position=position, reason=self._audit_reason)

            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=5,
                level="info",
                message=f"Reordered {len(bulk_payload)} channels/categories.",
                result=result,
            )
        except (discord.Forbidden, discord.HTTPException) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=5,
                level="error",
                message=f"Failed to reorder channels: {exc}",
                result=result,
            )

    async def _phase_6_safe_purge(
        self,
        guild: discord.Guild,
        plan: GuildTreeSchema,
        actor: discord.Member | None,
        semaphore: asyncio.Semaphore,
        job_id: str,
        result: ReconcileResultSchema,
    ) -> None:
        """Phase 6: Safely delete channels, categories, and roles flagged with delete=True."""
        await self._emit(
            job_id=job_id,
            guild_id=guild.id,
            phase=6,
            level="info",
            message="Phase 6: Executing safe purge of unprotected items marked for deletion.",
            result=result,
        )

        # 1. Delete channels first
        for chan_spec in plan.channels:
            if not chan_spec.delete or chan_spec.id is None:
                continue
            if chan_spec.protected:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="warning",
                    message=(
                        f"Skipped deleting channel '{chan_spec.name}' "
                        f"(id={chan_spec.id}): marked as protected."
                    ),
                    result=result,
                )
                continue

            existing = guild.get_channel(chan_spec.id)
            if existing is None or isinstance(existing, discord.CategoryChannel):
                continue
            try:
                async with semaphore:
                    protected_ids = await self._fetch_live_protected_channel_ids(guild)
                    if protected_ids is not None and chan_spec.id not in protected_ids:
                        await existing.delete(reason=self._audit_reason)
                if protected_ids is None:
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=6,
                        level="error",
                        message="Could not verify current Discord system channels. Purge stopped.",
                        result=result,
                    )
                    return
                if chan_spec.id in protected_ids:
                    await self._emit(
                        job_id=job_id,
                        guild_id=guild.id,
                        phase=6,
                        level="warning",
                        message=f"Skipped deleting Discord system channel '{existing.name}'.",
                        result=result,
                    )
                    continue
                result.channels_deleted += 1
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="info",
                    message=f"Deleted channel '{existing.name}' (id={existing.id}).",
                    result=result,
                )
            except discord.HTTPException as exc:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="error",
                    message=f"Failed to delete channel '{existing.name}' (id={existing.id}): {exc}",
                    result=result,
                )

        # 2. Delete categories next
        for cat_spec in plan.categories:
            if not cat_spec.delete or cat_spec.id is None:
                continue
            if cat_spec.protected:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="warning",
                    message=(
                        f"Skipped deleting protected category '{cat_spec.name}' (id={cat_spec.id})."
                    ),
                    result=result,
                )
                continue

            existing = guild.get_channel(cat_spec.id)
            if not isinstance(existing, discord.CategoryChannel):
                continue
            try:
                async with semaphore:
                    await existing.delete(reason=self._audit_reason)
                result.categories_deleted += 1
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="info",
                    message=f"Deleted category '{existing.name}' (id={existing.id}).",
                    result=result,
                )
            except (discord.Forbidden, discord.HTTPException, discord.NotFound) as exc:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="error",
                    message=(
                        f"Failed to delete category '{existing.name}' (id={existing.id}): {exc}"
                    ),
                    result=result,
                )

        # 3. Delete roles last
        for role_spec in plan.roles:
            if not role_spec.delete or role_spec.id is None:
                continue
            if role_spec.protected or role_spec.is_default or role_spec.managed:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="warning",
                    message=(
                        f"Skipped deleting protected/managed/default role "
                        f"'{role_spec.name}' (id={role_spec.id})."
                    ),
                    result=result,
                )
                continue

            existing_role = guild.get_role(role_spec.id)
            if existing_role is None:
                continue
            if existing_role.is_default() or existing_role.managed:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="warning",
                    message=(
                        f"Skipped deleting Discord-managed/default role "
                        f"'{existing_role.name}' (id={existing_role.id})."
                    ),
                    result=result,
                )
                continue

            allowed, denial_reason = self._can_manage_role(guild, existing_role, actor)
            if not allowed:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="warning",
                    message=denial_reason or f"Cannot delete role '{existing_role.name}'.",
                    result=result,
                )
                continue

            try:
                async with semaphore:
                    await existing_role.delete(reason=self._audit_reason)
                result.roles_deleted += 1
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="info",
                    message=f"Deleted role '{existing_role.name}' (id={existing_role.id}).",
                    result=result,
                )
            except (discord.Forbidden, discord.HTTPException, discord.NotFound) as exc:
                await self._emit(
                    job_id=job_id,
                    guild_id=guild.id,
                    phase=6,
                    level="error",
                    message=(
                        f"Failed to delete role '{existing_role.name}' "
                        f"(id={existing_role.id}): {exc}"
                    ),
                    result=result,
                )
