"""Async Discord REST API client (aiohttp) for Zero-Trust checks and tree snapshots."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import aiohttp
from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.api import AuthenticatedUserSchema, GuildSummarySchema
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
PERM_ADMINISTRATOR = 1 << 3
PERM_MANAGE_GUILD = 1 << 5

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
    ) -> Any:
        """Execute an async HTTP request against Discord REST API and parse JSON."""
        url = f"{DISCORD_API_BASE}{path}"
        try:
            async with self._session.request(
                method,
                url,
                headers=headers,
                data=data,
                timeout=aiohttp.ClientTimeout(total=15),
                allow_redirects=False,
            ) as response:
                if not 200 <= response.status < 300:
                    raise DiscordAPIError(
                        response.status,
                        f"Discord API {method} {path} returned {response.status}.",
                    )
                return await response.json()
        except (aiohttp.ClientError, TimeoutError, ValueError) as exc:
            logger.error("Discord REST network error on %s %s: %s", method, path, exc)
            raise DiscordAPIError(502, f"Discord API connection error: {exc}") from exc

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
    ) -> ActorGuildContext:
        """Fetch live guild state, actor permissions, and role hierarchy from Discord REST API."""
        headers = self._bot_headers()
        bot_id = await self._get_bot_user_id()

        guild_data = await self._request_json("GET", f"/guilds/{guild_id}", headers=headers)
        roles_data = await self._request_json("GET", f"/guilds/{guild_id}/roles", headers=headers)
        channels_data = await self._request_json(
            "GET", f"/guilds/{guild_id}/channels", headers=headers
        )
        actor_member = await self._request_json(
            "GET", f"/guilds/{guild_id}/members/{actor_id}", headers=headers
        )
        bot_member = await self._request_json(
            "GET", f"/guilds/{guild_id}/members/{bot_id}", headers=headers
        )

        owner_id = int(guild_data["owner_id"])
        roles_by_id = {int(role["id"]): role for role in roles_data}

        actor_perms, actor_top = _compute_member_permissions_and_top_role(
            guild_id=guild_id,
            owner_id=owner_id,
            member_id=actor_id,
            member_role_ids=actor_member.get("roles", []),
            roles_by_id=roles_by_id,
        )
        _bot_perms, bot_top = _compute_member_permissions_and_top_role(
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
        )
