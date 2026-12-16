"""WAL creation intent and Audit Log recovery helpers for GuildReconciler."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from typing import Any

import discord

logger = logging.getLogger("visionbot.reconciler.recovery")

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


class CreationRecoveryPendingError(RuntimeError):
    """Raised when an in-flight creation intent cannot be verified without duplication risk."""


def matches_channel_type(channel: Any, expected_type: str) -> bool:
    """Check whether a live Discord channel matches the expected ChannelType."""
    ch_type = getattr(channel, "type", None)
    expected_enum = _DISCORD_CHANNEL_TYPE_MAP.get(expected_type)
    if isinstance(ch_type, discord.ChannelType) and expected_enum is not None:
        return ch_type == expected_enum
    classes = _CHANNEL_TYPE_CLASSES.get(expected_type)
    return isinstance(channel, classes) if classes is not None else True


def is_definitive_client_rejection(exc: BaseException) -> bool:
    """Return True when Discord definitively rejected a creation without applying it."""
    if isinstance(exc, (ValueError, discord.Forbidden)):
        return True
    if isinstance(exc, discord.HTTPException):
        return getattr(exc, "status", None) in (400, 403, 404)
    return False


async def collect_live_items(guild: discord.Guild, kind: str) -> list[Any] | None:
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


async def build_creation_intent(
    guild: discord.Guild,
    *,
    kind: str,
    name: str,
    channel_type: str | None = None,
    category_id: int | None = None,
    cached_baseline_ids: list[int] | None = None,
) -> tuple[dict[str, Any], list[int] | None]:
    """Build a WAL creation intent capturing pre-existing resource IDs before mutation."""
    if cached_baseline_ids is not None:
        baseline_known = True
        baseline_ids = sorted(cached_baseline_ids)
    else:
        items = await collect_live_items(guild, kind)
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
    return intent, (list(baseline_ids) if baseline_known else None)


async def recover_created_resource_id(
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
                if channel_type is not None and not matches_channel_type(existing, channel_type):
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


async def recover_from_live_diff(
    guild: discord.Guild,
    *,
    kind: str,
    intent: dict[str, Any],
    name: str,
    claimed_ids: set[int],
    channel_type: str | None = None,
    category_id: int | None = None,
) -> int | None:
    """Locate an unverified creation candidate by diffing live guild state against WAL baseline."""
    if not intent.get("baseline_known", False):
        return None
    items = await collect_live_items(guild, kind)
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
            if channel_type is not None and not matches_channel_type(item, channel_type):
                continue
            if getattr(item, "category_id", None) != category_id:
                continue
        matches.append(item_id)

    return matches[0] if len(matches) == 1 else None


async def resolve_pending_creation(
    guild: discord.Guild,
    *,
    job_id: str,
    kind: str,
    temp_id: str,
    name: str,
    id_map: dict[str, int],
    pending_intents: dict[tuple[str, str], dict[str, Any]] | None,
    on_resource_mapped: Callable[[str, str, int], Awaitable[None]] | None,
    emit_event: Callable[[str, str], Awaitable[None]],
    channel_type: str | None = None,
    category_id: int | None = None,
) -> int | None:
    """Resolve a pending creation intent via Audit Log or defer pending recovery."""
    intent = (pending_intents or {}).get((kind, temp_id))
    if intent is None:
        return None

    recovered_id = await recover_created_resource_id(
        guild,
        job_id=job_id,
        kind=kind,
        temp_id=temp_id,
        channel_type=channel_type,
    )
    if recovered_id is not None:
        id_map[temp_id] = recovered_id
        if on_resource_mapped is not None:
            await on_resource_mapped(kind, temp_id, recovered_id)
        if pending_intents is not None:
            pending_intents.pop((kind, temp_id), None)
        await emit_event(
            "info",
            f"Recovered previously created {kind} '{name}' (id={recovered_id}, temp_id={temp_id}).",
        )
        return recovered_id

    candidate_id = await recover_from_live_diff(
        guild,
        kind=kind,
        intent=intent,
        name=name,
        claimed_ids=set(id_map.values()),
        channel_type=channel_type,
        category_id=category_id,
    )
    candidate_note = (
        f" (unverified inventory candidate id={candidate_id} not adopted)"
        if candidate_id is not None
        else ""
    )
    message = (
        f"Pending creation intent for {kind} '{name}' "
        f"(job_id={job_id}, temp_id={temp_id}) could not be "
        f"verified in Audit Log{candidate_note}; deferring retry."
    )
    await emit_event("warning", message)
    raise CreationRecoveryPendingError(message)
