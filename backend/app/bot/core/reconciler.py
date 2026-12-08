"""Six-phase DAG reconciliation engine for declarative Discord guild management."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any, Protocol
from uuid import uuid4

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
    ) -> ReconcileResultSchema:
        """Execute the 6-phase DAG reconciliation plan on the target guild."""
        resolved_job_id = job_id or uuid4().hex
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
        )
        await self._phase_4_channels(
            guild,
            plan,
            semaphore,
            resolved_job_id,
            result,
            created_roles,
            on_resource_mapped,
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

            if resolved_spec.id is None:
                await self._create_role(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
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
    ) -> None:
        """Create a single new role and record its temp_id -> real id mapping."""
        try:
            async with semaphore:
                created = await guild.create_role(
                    name=spec.name,
                    permissions=discord.Permissions(spec.permissions),
                    colour=discord.Colour(spec.color),
                    hoist=spec.hoist,
                    mentionable=spec.mentionable,
                    reason=self._audit_reason,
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
        except (discord.Forbidden, discord.HTTPException) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=1,
                level="error",
                message=f"Failed to create role '{spec.name}': {exc}",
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

            if resolved_spec.id is None:
                await self._create_category(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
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
    ) -> None:
        """Create a new Discord category with resolved role overwrites."""
        try:
            overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            async with semaphore:
                created = await guild.create_category(
                    name=spec.name,
                    overwrites=overwrites,
                    reason=self._audit_reason,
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
        except (discord.HTTPException, ValueError) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=3,
                level="error",
                message=f"Failed to create category '{spec.name}': {exc}",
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

            if resolved_spec.id is None:
                await self._create_channel(
                    guild,
                    resolved_spec,
                    semaphore,
                    job_id,
                    result,
                    created_roles,
                    on_resource_mapped,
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
    ) -> None:
        """Create a new channel of the specified type with resolved category and overwrites."""
        try:
            category = self._resolve_category(guild, spec, result.category_id_map)
            overwrites = self._resolve_overwrites(
                guild, spec.overwrites, result.role_id_map, created_roles
            )
            async with semaphore:
                if spec.type in ("text", "announcement"):
                    created: discord.abc.GuildChannel = await guild.create_text_channel(
                        name=spec.name,
                        category=category,
                        overwrites=overwrites,
                        topic=spec.topic,
                        nsfw=spec.nsfw,
                        slowmode_delay=spec.slowmode_delay,
                        news=(spec.type == "announcement"),
                        reason=self._audit_reason,
                    )
                elif spec.type == "voice":
                    voice_kwargs: dict[str, Any] = {
                        "name": spec.name,
                        "category": category,
                        "overwrites": overwrites,
                        "nsfw": spec.nsfw,
                        "reason": self._audit_reason,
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
                        "reason": self._audit_reason,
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
                        reason=self._audit_reason,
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
        except (discord.HTTPException, ValueError) as exc:
            await self._emit(
                job_id=job_id,
                guild_id=guild.id,
                phase=4,
                level="error",
                message=f"Failed to create channel '{spec.name}': {exc}",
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
                        f"Skipped deleting protected channel '{chan_spec.name}' "
                        f"(id={chan_spec.id})."
                    ),
                    result=result,
                )
                continue

            existing = guild.get_channel(chan_spec.id)
            if existing is None or isinstance(existing, discord.CategoryChannel):
                continue
            try:
                async with semaphore:
                    await existing.delete(reason=self._audit_reason)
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
