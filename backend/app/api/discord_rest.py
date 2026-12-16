"""Async Discord REST API client (aiohttp) for Zero-Trust checks and tree snapshots."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

import aiohttp
from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.api import (
    AuthenticatedUserSchema,
    GuildMemberSummarySchema,
    GuildSummarySchema,
)
from app.schemas.structure import (
    CategorySchema,
    ChannelSchema,
    ChannelType,
    GuildTreeSchema,
    PermissionOverwriteSchema,
    RoleSchema,
)

logger = logging.getLogger("visionbot.api.discord_rest")

DISCORD_API_BASE = "https://discord.com/api/v10"
PERM_KICK_MEMBERS = 1 << 1
PERM_BAN_MEMBERS = 1 << 2
PERM_ADMINISTRATOR = 1 << 3
PERM_MANAGE_CHANNELS = 1 << 4
PERM_MANAGE_GUILD = 1 << 5
PERM_MANAGE_ROLES = 1 << 28
PERM_MODERATE_MEMBERS = 1 << 40

_REST_CHANNEL_TYPE_MAP: dict[int, ChannelType] = {
    0: "text",
    2: "voice",
    5: "announcement",
    13: "stage",
    15: "forum",
}

_SYSTEM_CHANNEL_FIELDS: tuple[str, ...] = (
    "system_channel_id",
    "rules_channel_id",
    "public_updates_channel_id",
    "safety_alerts_channel_id",
    "afk_channel_id",
    "widget_channel_id",
)


class DiscordAPIError(Exception):
    """Raised when Discord REST API returns an unexpected HTTP status."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class ZeroTrustDeniedError(Exception):
    """Raised when a real-time Zero-Trust permission or role hierarchy check fails."""


@dataclass(frozen=True, slots=True)
class ActorGuildContext:
    """Real-time Discord permission and role hierarchy context for a guild mutation."""

    guild_id: int
    guild_name: str
    guild_icon: str | None
    owner_id: int
    actor_id: int
    actor_permissions: int
    actor_top_role_position: int
    bot_top_role_position: int
    roles_by_id: dict[int, dict[str, Any]]
    live_tree: GuildTreeSchema
    bot_permissions: int | None = None

    @property
    def actor_is_owner(self) -> bool:
        return self.actor_id == self.owner_id

    @property
    def actor_is_admin(self) -> bool:
        return self.actor_is_owner or bool(self.actor_permissions & PERM_ADMINISTRATOR)

    @property
    def actor_can_manage_guild(self) -> bool:
        return self.actor_is_admin or bool(self.actor_permissions & PERM_MANAGE_GUILD)


def _compute_member_permissions_and_top_role(
    *,
    guild_id: int,
    owner_id: int,
    member_id: int,
    member_role_ids: list[str],
    roles_by_id: dict[int, dict[str, Any]],
) -> tuple[int, int]:
    """Compute effective permission bitmask and highest role position for a member."""
    role_ids = {int(rid) for rid in member_role_ids if str(rid).isdigit()}
    everyone = roles_by_id.get(guild_id)
    perms = int(everyone.get("permissions", 0)) if everyone is not None else 0
    top_pos = int(everyone.get("position", 0)) if everyone is not None else 0

    for rid in role_ids:
        role = roles_by_id.get(rid)
        if role is None:
            continue
        perms |= int(role.get("permissions", 0))
        top_pos = max(top_pos, int(role.get("position", 0)))

    if member_id == owner_id:
        perms |= PERM_ADMINISTRATOR

    return perms, top_pos


def _parse_rest_overwrites(raw_overwrites: list[dict[str, Any]]) -> list[PermissionOverwriteSchema]:
    """Convert raw Discord REST permission_overwrites into PermissionOverwriteSchema list."""
    parsed: list[PermissionOverwriteSchema] = []
    for item in raw_overwrites:
        allow_val = int(item.get("allow", 0))
        deny_val = int(item.get("deny", 0))
        if allow_val == 0 and deny_val == 0:
            continue
        target_type = "role" if int(item.get("type", 0)) == 0 else "member"
        parsed.append(
            PermissionOverwriteSchema(
                target_type=target_type,
                target_id=int(item["id"]),
                allow=allow_val,
                deny=deny_val,
            )
        )
    parsed.sort(key=lambda ow: (ow.target_type, ow.target_id or 0))
    return parsed


def build_tree_from_rest(
    *,
    guild_data: dict[str, Any],
    roles_data: list[dict[str, Any]],
    channels_data: list[dict[str, Any]],
) -> GuildTreeSchema:
    """Build a strict GuildTreeSchema from Discord REST API JSON payloads."""
    guild_id = int(guild_data["id"])
    guild_name = str(guild_data["name"])

    roles: list[RoleSchema] = []
    for role in sorted(roles_data, key=lambda r: int(r.get("position", 0))):
        role_id = int(role["id"])
        is_default = role_id == guild_id
        managed = bool(role.get("managed", False))
        roles.append(
            RoleSchema(
                id=role_id,
                name=str(role["name"]),
                color=int(role.get("color", 0)),
                permissions=int(role.get("permissions", 0)),
                hoist=bool(role.get("hoist", False)),
                mentionable=bool(role.get("mentionable", False)),
                position=int(role.get("position", 0)),
                is_default=is_default,
                managed=managed,
                protected=is_default or managed,
                delete=False,
            )
        )

    categories: list[CategorySchema] = []
    channels: list[ChannelSchema] = []

    raw_categories = [c for c in channels_data if int(c.get("type", -1)) == 4]
    for cat in sorted(raw_categories, key=lambda c: int(c.get("position", 0))):
        categories.append(
            CategorySchema(
                id=int(cat["id"]),
                name=str(cat["name"]),
                position=int(cat.get("position", 0)),
                overwrites=_parse_rest_overwrites(cat.get("permission_overwrites", [])),
                protected=False,
                delete=False,
            )
        )

    protected_channel_ids: set[int] = set()
    for field in _SYSTEM_CHANNEL_FIELDS:
        raw_id = guild_data.get(field)
        if raw_id is not None and str(raw_id).isdigit():
            protected_channel_ids.add(int(raw_id))

    raw_channels = [c for c in channels_data if int(c.get("type", -1)) in _REST_CHANNEL_TYPE_MAP]
    for ch in sorted(
        raw_channels,
        key=lambda c: (int(c.get("parent_id") or 0), int(c.get("position", 0))),
    ):
        ch_type = _REST_CHANNEL_TYPE_MAP[int(ch["type"])]
        channel_id = int(ch["id"])
        parent_raw = ch.get("parent_id")
        channels.append(
            ChannelSchema(
                id=channel_id,
                name=str(ch["name"]),
                type=ch_type,
                position=int(ch.get("position", 0)),
                category_id=int(parent_raw) if parent_raw is not None else None,
                topic=ch.get("topic"),
                nsfw=bool(ch.get("nsfw", False)),
                slowmode_delay=int(ch.get("rate_limit_per_user") or 0),
                bitrate=int(ch["bitrate"]) if ch.get("bitrate") is not None else None,
                user_limit=int(ch["user_limit"]) if ch.get("user_limit") is not None else None,
                overwrites=_parse_rest_overwrites(ch.get("permission_overwrites", [])),
                protected=channel_id in protected_channel_ids,
                delete=False,
            )
        )

    return GuildTreeSchema(
        guild_id=guild_id,
        guild_name=guild_name,
        captured_at=datetime.now(UTC),
        roles=roles,
        categories=categories,
        channels=channels,
    )


def _has_role_mutations(context: ActorGuildContext, plan: GuildTreeSchema) -> bool:
    """Return True if the plan creates, edits, reorders, or deletes any unprotected role."""
    for role_spec in plan.roles:
        if role_spec.id is None:
            if not role_spec.delete:
                return True
            continue
        existing = context.roles_by_id.get(role_spec.id)
        if existing is None:
            return True
        is_managed = bool(existing.get("managed", False))
        is_default = role_spec.id == context.guild_id
        if role_spec.delete:
            if not (role_spec.protected or is_managed or is_default):
                return True
            continue
        if is_managed:
            continue
        if (
            str(existing.get("name", "")) != role_spec.name
            or int(existing.get("color", 0)) != role_spec.color
            or int(existing.get("permissions", 0)) != role_spec.permissions
            or bool(existing.get("hoist", False)) != role_spec.hoist
            or bool(existing.get("mentionable", False)) != role_spec.mentionable
            or (
                not is_default
                and role_spec.position > 0
                and int(existing.get("position", 0)) != role_spec.position
            )
        ):
            return True
    return False


def _has_channel_mutations(context: ActorGuildContext, plan: GuildTreeSchema) -> bool:
    """Return True if the plan creates, edits, reorders, or deletes any category/channel."""
    live_cats = {cat.id: cat for cat in context.live_tree.categories if cat.id is not None}
    for cat_spec in plan.categories:
        if cat_spec.id is None:
            if not cat_spec.delete:
                return True
            continue
        existing_cat = live_cats.get(cat_spec.id)
        if existing_cat is None:
            return True
        if cat_spec.delete:
            if not cat_spec.protected:
                return True
            continue
        if (
            existing_cat.name != cat_spec.name
            or existing_cat.position != cat_spec.position
            or _overwrite_masks(existing_cat.overwrites) != _overwrite_masks(cat_spec.overwrites)
        ):
            return True

    live_chans = {ch.id: ch for ch in context.live_tree.channels if ch.id is not None}
    for ch_spec in plan.channels:
        if ch_spec.id is None:
            if not ch_spec.delete:
                return True
            continue
        existing_ch = live_chans.get(ch_spec.id)
        if existing_ch is None:
            return True
        if ch_spec.delete:
            if not ch_spec.protected:
                return True
            continue
        if (
            existing_ch.name != ch_spec.name
            or existing_ch.position != ch_spec.position
            or existing_ch.category_id != ch_spec.category_id
            or ch_spec.category_temp_id is not None
            or (existing_ch.topic or "") != (ch_spec.topic or "")
            or existing_ch.nsfw != ch_spec.nsfw
            or existing_ch.slowmode_delay != ch_spec.slowmode_delay
            or (ch_spec.bitrate is not None and existing_ch.bitrate != ch_spec.bitrate)
            or (ch_spec.user_limit is not None and existing_ch.user_limit != ch_spec.user_limit)
            or _overwrite_masks(existing_ch.overwrites) != _overwrite_masks(ch_spec.overwrites)
        ):
            return True
    return False


def validate_plan_hierarchy(context: ActorGuildContext, plan: GuildTreeSchema) -> None:
    """Enforce Zero-Trust role hierarchy and permission-grant rules before enqueuing."""
    if not context.actor_can_manage_guild:
        raise ZeroTrustDeniedError(
            "Actor lacks Administrator or Manage Guild permission in this guild."
        )

    for role_spec in plan.roles:
        if role_spec.is_default and role_spec.id != context.guild_id:
            raise ZeroTrustDeniedError("Only the guild's actual @everyone role can be default.")
        if role_spec.id == context.guild_id:
            if role_spec.delete:
                raise ZeroTrustDeniedError("Cannot delete the @everyone default role.")
            if not context.actor_is_admin:
                everyone = context.roles_by_id.get(context.guild_id)
                current_perms = int(everyone.get("permissions", 0)) if everyone else 0
                granted = role_spec.permissions & ~current_perms
                if granted & ~context.actor_permissions:
                    raise ZeroTrustDeniedError(
                        "Actor cannot grant permissions they do not possess on @everyone."
                    )
            continue

        existing = context.roles_by_id.get(role_spec.id) if role_spec.id is not None else None
        if existing is not None:
            existing_pos = int(existing.get("position", 0))
            is_managed = bool(existing.get("managed", False))
            if role_spec.delete and (role_spec.protected or is_managed):
                continue

            is_mutated = (
                role_spec.delete
                or str(existing.get("name", "")) != role_spec.name
                or int(existing.get("color", 0)) != role_spec.color
                or int(existing.get("permissions", 0)) != role_spec.permissions
                or bool(existing.get("hoist", False)) != role_spec.hoist
                or bool(existing.get("mentionable", False)) != role_spec.mentionable
                or existing_pos != role_spec.position
            )
            if is_mutated and not is_managed:
                if existing_pos >= context.bot_top_role_position:
                    raise ZeroTrustDeniedError(
                        f"Bot top role does not outrank role '{role_spec.name}' ({role_spec.id})."
                    )
                if not context.actor_is_owner and existing_pos >= context.actor_top_role_position:
                    raise ZeroTrustDeniedError(
                        f"Actor top role does not outrank role '{role_spec.name}' ({role_spec.id})."
                    )

        if not role_spec.delete:
            current_perms = int(existing.get("permissions", 0)) if existing is not None else 0
            granted = role_spec.permissions & ~current_perms
            if not context.actor_is_admin and (granted & ~context.actor_permissions):
                raise ZeroTrustDeniedError(
                    f"Actor cannot grant unowned permissions on role '{role_spec.name}'."
                )

            if role_spec.position > 0:
                existing_pos = int(existing.get("position", -1)) if existing is not None else -1
                if existing_pos != role_spec.position:
                    if role_spec.position >= context.bot_top_role_position:
                        raise ZeroTrustDeniedError(
                            f"Target position {role_spec.position} for '{role_spec.name}' "
                            "exceeds bot role hierarchy."
                        )
                    if (
                        not context.actor_is_owner
                        and role_spec.position >= context.actor_top_role_position
                    ):
                        raise ZeroTrustDeniedError(
                            f"Target position {role_spec.position} for '{role_spec.name}' "
                            "exceeds actor role hierarchy."
                        )

    if not context.actor_is_admin:
        live_channels = {
            item.id: item for item in [*context.live_tree.categories, *context.live_tree.channels]
        }
        for item in [*plan.categories, *plan.channels]:
            if item.delete:
                continue
            previous = live_channels.get(item.id)
            current = _overwrite_masks(previous.overwrites if previous is not None else [])
            desired = _overwrite_masks(item.overwrites)
            for target in current.keys() | desired.keys():
                was_allowed, was_denied = current.get(target, (0, 0))
                now_allowed, now_denied = desired.get(target, (0, 0))
                granted = (now_allowed & ~was_allowed) | (was_denied & ~now_denied)
                if granted & ~context.actor_permissions:
                    raise ZeroTrustDeniedError(
                        f"Actor cannot grant unowned channel permissions on '{item.name}'."
                    )

    has_role_mutations = _has_role_mutations(context, plan)
    has_channel_mutations = _has_channel_mutations(context, plan)

    if not context.actor_is_admin:
        if has_role_mutations and not (context.actor_permissions & PERM_MANAGE_ROLES):
            raise ZeroTrustDeniedError("Actor lacks Manage Roles permission to modify roles.")
        if has_channel_mutations and not (context.actor_permissions & PERM_MANAGE_CHANNELS):
            raise ZeroTrustDeniedError(
                "Actor lacks Manage Channels permission to modify channels or categories."
            )

    if context.bot_permissions is not None and not (context.bot_permissions & PERM_ADMINISTRATOR):
        if has_role_mutations and not (context.bot_permissions & PERM_MANAGE_ROLES):
            raise ZeroTrustDeniedError("Bot lacks Manage Roles permission in this guild.")
        if has_channel_mutations and not (context.bot_permissions & PERM_MANAGE_CHANNELS):
            raise ZeroTrustDeniedError("Bot lacks Manage Channels permission in this guild.")


def _overwrite_masks(
    overwrites: list[PermissionOverwriteSchema],
) -> dict[tuple[str, int | str | None], tuple[int, int]]:
    return {
        (item.target_type, item.target_id or item.target_temp_id): (item.allow, item.deny)
        for item in overwrites
    }


class DiscordRestClient:
    """Async Discord REST API client backed by aiohttp.ClientSession."""

    def __init__(self, session: aiohttp.ClientSession, settings: Settings) -> None:
        self._session = session
        self._settings = settings
        self._bot_user_id: int | None = None

    async def _request_json(
        self,
        method: str,
        path: str,
        *,
        headers: dict[str, str],
        data: dict[str, str] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> Any:
        """Execute an async HTTP request against Discord REST API with 429 retry handling."""
        url = f"{DISCORD_API_BASE}{path}"
        max_attempts = 3
        for attempt in range(max_attempts):
            try:
                async with self._session.request(
                    method,
                    url,
                    headers=headers,
                    data=data,
                    json=json_body,
                    timeout=aiohttp.ClientTimeout(total=15),
                    allow_redirects=False,
                ) as response:
                    if response.status == 429 and attempt + 1 < max_attempts:
                        retry_after = 1.0
                        header_retry = response.headers.get("Retry-After")
                        if header_retry:
                            try:
                                retry_after = float(header_retry)
                            except ValueError:
                                retry_after = 1.0
                        else:
                            try:
                                body = await response.json()
                                if isinstance(body, dict) and "retry_after" in body:
                                    retry_after = float(body["retry_after"])
                            except (aiohttp.ClientError, ValueError, TypeError):
                                retry_after = 1.0
                        wait_seconds = min(5.0, max(0.1, retry_after))
                        logger.warning(
                            "Discord REST 429 on %s %s; retrying in %.2fs.",
                            method,
                            path,
                            wait_seconds,
                        )
                        await asyncio.sleep(wait_seconds)
                        continue
                    if not 200 <= response.status < 300:
                        error_preview = ""
                        try:
                            error_preview = (await response.text())[:200]
                        except (aiohttp.ClientError, UnicodeDecodeError):
                            error_preview = ""
                        logger.warning(
                            "Discord API %s %s returned %d: %s",
                            method,
                            path,
                            response.status,
                            error_preview,
                        )
                        raise DiscordAPIError(
                            response.status,
                            f"Discord API {method} {path} returned {response.status}.",
                        )
                    if response.status == 204 or response.content_length == 0:
                        return None
                    return await response.json()
            except (aiohttp.ClientError, TimeoutError, ValueError) as exc:
                logger.error("Discord REST network error on %s %s: %s", method, path, exc)
                raise DiscordAPIError(502, f"Discord API connection error: {exc}") from exc
        raise DiscordAPIError(429, f"Discord API {method} {path} rate-limited.")

    def _bot_headers(self) -> dict[str, str]:
        token = self._settings.discord_bot_token.strip()
        if not token:
            raise DiscordAPIError(500, "DISCORD_BOT_TOKEN is not configured.")
        return {"Authorization": f"Bot {token}"}

    async def exchange_oauth_code(
        self,
        code: str,
        *,
        redirect_uri: str | None = None,
    ) -> str:
        """Exchange a Discord OAuth2 authorization code for a user access token."""
        form = {
            "client_id": self._settings.discord_client_id,
            "client_secret": self._settings.discord_client_secret,
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri or self._settings.discord_redirect_uri,
        }
        payload = await self._request_json(
            "POST",
            "/oauth2/token",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            data=form,
        )
        access_token = payload.get("access_token")
        if not isinstance(access_token, str) or not access_token:
            raise DiscordAPIError(502, "Discord OAuth2 response missing access_token.")
        return access_token

    async def fetch_oauth_user(self, discord_access_token: str) -> AuthenticatedUserSchema:
        """Return the identified Discord user only for grants issued to this application."""
        if not self._settings.discord_client_id.isdecimal():
            raise DiscordAPIError(502, "Discord OAuth2 client ID is not configured.")
        data = await self._request_json(
            "GET",
            "/oauth2/@me",
            headers={"Authorization": f"Bearer {discord_access_token}"},
        )
        try:
            if str(data["application"]["id"]) != self._settings.discord_client_id:
                raise DiscordAPIError(401, "Discord OAuth2 grant belongs to another application.")
            user = data.get("user")
            if not isinstance(user, dict):
                raise DiscordAPIError(401, "Discord OAuth2 grant has no identified user.")
            return AuthenticatedUserSchema(
                user_id=int(user["id"]),
                username=user["username"],
                avatar=user.get("avatar"),
            )
        except (AttributeError, KeyError, TypeError, ValueError, ValidationError) as exc:
            raise DiscordAPIError(502, "Invalid Discord OAuth2 authorization response.") from exc

    async def fetch_user_manageable_guilds(
        self,
        discord_access_token: str,
    ) -> list[GuildSummarySchema]:
        """Fetch Discord guilds where the user holds Administrator or Manage Guild."""
        raw_guilds = await self._request_json(
            "GET",
            "/users/@me/guilds",
            headers={"Authorization": f"Bearer {discord_access_token}"},
        )
        manageable: list[GuildSummarySchema] = []
        for item in raw_guilds:
            perms = int(item.get("permissions", 0))
            is_owner = bool(item.get("owner", False))
            if is_owner or (perms & (PERM_ADMINISTRATOR | PERM_MANAGE_GUILD)):
                manageable.append(
                    GuildSummarySchema(
                        id=int(item["id"]),
                        name=str(item["name"]),
                        icon=item.get("icon"),
                        owner=is_owner,
                        permissions=perms,
                    )
                )
        return manageable

    async def _get_bot_user_id(self) -> int:
        """Resolve and cache the bot's own Discord user ID."""
        if self._bot_user_id is not None:
            return self._bot_user_id
        data = await self._request_json("GET", "/users/@me", headers=self._bot_headers())
        self._bot_user_id = int(data["id"])
        return self._bot_user_id

    async def fetch_actor_guild_context(
        self,
        guild_id: int,
        actor_id: int,
        *,
        include_channels: bool = True,
    ) -> ActorGuildContext:
        """Fetch live guild state, actor permissions, and role hierarchy from Discord REST API."""
        headers = self._bot_headers()
        bot_id = await self._get_bot_user_id()

        requests = [
            self._request_json("GET", f"/guilds/{guild_id}", headers=headers),
            self._request_json("GET", f"/guilds/{guild_id}/roles", headers=headers),
            self._request_json("GET", f"/guilds/{guild_id}/members/{actor_id}", headers=headers),
            self._request_json("GET", f"/guilds/{guild_id}/members/{bot_id}", headers=headers),
        ]
        if include_channels:
            requests.append(
                self._request_json("GET", f"/guilds/{guild_id}/channels", headers=headers)
            )

        responses = await asyncio.gather(*requests)
        guild_data = responses[0]
        roles_data = responses[1]
        actor_member = responses[2]
        bot_member = responses[3]
        channels_data = responses[4] if include_channels else []

        owner_id = int(guild_data["owner_id"])
        roles_by_id = {int(role["id"]): role for role in roles_data}

        actor_perms, actor_top = _compute_member_permissions_and_top_role(
            guild_id=guild_id,
            owner_id=owner_id,
            member_id=actor_id,
            member_role_ids=actor_member.get("roles", []),
            roles_by_id=roles_by_id,
        )
        bot_perms, bot_top = _compute_member_permissions_and_top_role(
            guild_id=guild_id,
            owner_id=owner_id,
            member_id=bot_id,
            member_role_ids=bot_member.get("roles", []),
            roles_by_id=roles_by_id,
        )

        live_tree = build_tree_from_rest(
            guild_data=guild_data,
            roles_data=roles_data,
            channels_data=channels_data,
        )

        return ActorGuildContext(
            guild_id=guild_id,
            guild_name=str(guild_data["name"]),
            guild_icon=guild_data.get("icon"),
            owner_id=owner_id,
            actor_id=actor_id,
            actor_permissions=actor_perms,
            actor_top_role_position=actor_top,
            bot_top_role_position=bot_top,
            roles_by_id=roles_by_id,
            live_tree=live_tree,
            bot_permissions=bot_perms,
        )

    @staticmethod
    def _parse_member_summary(raw_member: dict[str, Any]) -> GuildMemberSummarySchema | None:
        """Normalize a Discord REST guild member payload into GuildMemberSummarySchema."""
        user = raw_member.get("user")
        if not isinstance(user, dict) or "id" not in user:
            return None
        username = str(user.get("username") or user["id"])[:100]
        display_raw = raw_member.get("nick") or user.get("global_name") or username
        display_name = str(display_raw)[:100]
        role_ids = [
            int(role_id)
            for role_id in raw_member.get("roles", [])
            if isinstance(role_id, int | str) and str(role_id).isdecimal()
        ]
        joined_raw = raw_member.get("joined_at")
        timeout_raw = raw_member.get("communication_disabled_until")
        return GuildMemberSummarySchema(
            user_id=int(user["id"]),
            username=username,
            display_name=display_name,
            avatar=user.get("avatar"),
            bot=bool(user.get("bot", False)),
            role_ids=role_ids,
            joined_at=joined_raw,
            communication_disabled_until=timeout_raw,
        )

    async def fetch_guild_members(
        self,
        guild_id: int,
        *,
        limit: int = 100,
    ) -> list[GuildMemberSummarySchema]:
        """List live guild members from Discord REST API."""
        clamped_limit = max(1, min(1000, int(limit)))
        raw_members = await self._request_json(
            "GET",
            f"/guilds/{guild_id}/members?limit={clamped_limit}",
            headers=self._bot_headers(),
        )
        if not isinstance(raw_members, list):
            return []
        members: list[GuildMemberSummarySchema] = []
        for item in raw_members:
            if not isinstance(item, dict):
                continue
            parsed = self._parse_member_summary(item)
            if parsed is not None:
                members.append(parsed)
        return members

    async def fetch_guild_member(self, guild_id: int, member_id: int) -> GuildMemberSummarySchema:
        """Fetch a single live guild member from Discord REST API."""
        raw_member = await self._request_json(
            "GET",
            f"/guilds/{guild_id}/members/{member_id}",
            headers=self._bot_headers(),
        )
        if not isinstance(raw_member, dict):
            raise DiscordAPIError(502, "Invalid Discord guild member response.")
        parsed = self._parse_member_summary(raw_member)
        if parsed is None:
            raise DiscordAPIError(502, "Discord guild member payload missing user object.")
        return parsed

    async def update_member_roles(
        self,
        guild_id: int,
        member_id: int,
        role_ids: list[int],
        *,
        reason: str | None = None,
    ) -> GuildMemberSummarySchema:
        """Replace a guild member's assigned role list via Discord REST API."""
        headers = {**self._bot_headers(), "Content-Type": "application/json"}
        if reason and reason.strip():
            headers["X-Audit-Log-Reason"] = quote(reason.strip()[:512])
        raw_member = await self._request_json(
            "PATCH",
            f"/guilds/{guild_id}/members/{member_id}",
            headers=headers,
            json_body={"roles": [str(role_id) for role_id in role_ids]},
        )
        if isinstance(raw_member, dict):
            parsed = self._parse_member_summary(raw_member)
            if parsed is not None:
                return parsed
        return await self.fetch_guild_member(guild_id, member_id)

    async def timeout_member(
        self,
        guild_id: int,
        member_id: int,
        duration_minutes: int,
        *,
        reason: str | None = None,
    ) -> GuildMemberSummarySchema:
        """Apply or clear a member's communication timeout via Discord REST API."""
        headers = {**self._bot_headers(), "Content-Type": "application/json"}
        if reason and reason.strip():
            headers["X-Audit-Log-Reason"] = quote(reason.strip()[:512])
        until_iso: str | None = None
        if duration_minutes > 0:
            until_iso = (datetime.now(UTC) + timedelta(minutes=duration_minutes)).isoformat()
        raw_member = await self._request_json(
            "PATCH",
            f"/guilds/{guild_id}/members/{member_id}",
            headers=headers,
            json_body={"communication_disabled_until": until_iso},
        )
        if isinstance(raw_member, dict):
            parsed = self._parse_member_summary(raw_member)
            if parsed is not None:
                return parsed
        return await self.fetch_guild_member(guild_id, member_id)

    async def kick_member(
        self,
        guild_id: int,
        member_id: int,
        *,
        reason: str | None = None,
    ) -> None:
        """Kick a member from the guild via Discord REST API."""
        headers = self._bot_headers()
        if reason and reason.strip():
            headers["X-Audit-Log-Reason"] = quote(reason.strip()[:512])
        await self._request_json(
            "DELETE",
            f"/guilds/{guild_id}/members/{member_id}",
            headers=headers,
        )

    async def ban_member(
        self,
        guild_id: int,
        member_id: int,
        *,
        reason: str | None = None,
        delete_message_seconds: int = 0,
    ) -> None:
        """Ban a user from the guild via Discord REST API."""
        headers = {**self._bot_headers(), "Content-Type": "application/json"}
        if reason and reason.strip():
            headers["X-Audit-Log-Reason"] = quote(reason.strip()[:512])
        await self._request_json(
            "PUT",
            f"/guilds/{guild_id}/bans/{member_id}",
            headers=headers,
            json_body={"delete_message_seconds": max(0, min(604800, delete_message_seconds))},
        )

    async def patch_channel(
        self,
        channel_id: int,
        payload: dict[str, Any],
        *,
        reason: str | None = None,
    ) -> None:
        """Patch a guild channel's properties (e.g., slowmode lockdown) via Discord REST API."""
        headers = {**self._bot_headers(), "Content-Type": "application/json"}
        if reason and reason.strip():
            headers["X-Audit-Log-Reason"] = quote(reason.strip()[:512])
        await self._request_json(
            "PATCH",
            f"/channels/{channel_id}",
            headers=headers,
            json_body=payload,
        )
