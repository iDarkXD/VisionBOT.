"""ID-based structural rollback planner using persisted guild-scoped resource lineage."""

from __future__ import annotations

from app.schemas.structure import (
    CategorySchema,
    ChannelSchema,
    GuildTreeSchema,
    PermissionOverwriteSchema,
    RoleSchema,
)


def _rewrite_overwrites(
    overwrites: list[PermissionOverwriteSchema],
    *,
    live_role_ids: set[int],
    remapped_role_ids: dict[int, int],
    recreated_role_temp_ids: dict[int, str],
) -> list[PermissionOverwriteSchema]:
    """Rewrite overwrite role references to persisted live IDs or recreated temp_ids."""
    rewritten: list[PermissionOverwriteSchema] = []
    for ow in overwrites:
        if ow.target_type == "member":
            rewritten.append(ow)
            continue

        if ow.target_id is not None:
            if ow.target_id in remapped_role_ids:
                rewritten.append(
                    PermissionOverwriteSchema(
                        target_type="role",
                        target_id=remapped_role_ids[ow.target_id],
                        target_temp_id=None,
                        allow=ow.allow,
                        deny=ow.deny,
                    )
                )
            elif ow.target_id in recreated_role_temp_ids:
                rewritten.append(
                    PermissionOverwriteSchema(
                        target_type="role",
                        target_id=None,
                        target_temp_id=recreated_role_temp_ids[ow.target_id],
                        allow=ow.allow,
                        deny=ow.deny,
                    )
                )
            elif ow.target_id in live_role_ids:
                rewritten.append(ow)
            continue

        if ow.target_temp_id is not None:
            rewritten.append(ow)

    return rewritten


def _resolve_persisted_id(
    source_id: int,
    *,
    persisted_map: dict[int, int],
    live_ids: set[int],
    claimed_ids: set[int],
) -> int | None:
    """Resolve a deleted snapshot ID through its persisted lineage chain if still live."""
    visited: set[int] = {source_id}
    cursor = persisted_map.get(source_id)
    while cursor is not None and cursor not in visited:
        if cursor in live_ids and cursor not in claimed_ids:
            return cursor
        visited.add(cursor)
        cursor = persisted_map.get(cursor)
    return None


def build_rollback_plan(
    live_tree: GuildTreeSchema,
    target_tree: GuildTreeSchema,
    *,
    persisted_role_map: dict[int, int] | None = None,
    persisted_category_map: dict[int, int] | None = None,
    persisted_channel_map: dict[int, int] | None = None,
) -> GuildTreeSchema:
    """Compute an ID-based 6-phase DAG plan to restore live_tree to target_tree.

    1. Resolves snapshot resources strictly by exact Discord ID or persisted guild-scoped
       lineage (`source_id -> current_id`), never by name heuristics.
    2. Converts missing snapshot resources into creation specs (`id=None`, deterministic
       `temp_id="rb_<kind>_<source_id>"`) and rewrites `category_id` / `overwrites.target_id`.
    3. Marks only unclaimed, unprotected, non-system live resources with `delete=True`.
    """
    role_lineage = persisted_role_map or {}
    cat_lineage = persisted_category_map or {}
    chan_lineage = persisted_channel_map or {}

    # --- Roles ---
    live_role_ids = {r.id for r in live_tree.roles if r.id is not None}
    claimed_live_role_ids: set[int] = set()
    remapped_role_ids: dict[int, int] = {}
    recreated_role_temp_ids: dict[int, str] = {}

    for role in target_tree.roles:
        if not role.delete and role.id is not None and role.id in live_role_ids:
            claimed_live_role_ids.add(role.id)

    planned_roles: list[RoleSchema] = []
    for role in target_tree.roles:
        if role.delete:
            continue
        if role.id is not None and role.id in live_role_ids:
            planned_roles.append(role.model_copy(update={"temp_id": None, "delete": False}))
        elif role.id is not None:
            if role.is_default or role.managed:
                continue
            mapped_id = _resolve_persisted_id(
                role.id,
                persisted_map=role_lineage,
                live_ids=live_role_ids,
                claimed_ids=claimed_live_role_ids,
            )
            if mapped_id is not None:
                claimed_live_role_ids.add(mapped_id)
                remapped_role_ids[role.id] = mapped_id
                planned_roles.append(
                    role.model_copy(update={"id": mapped_id, "temp_id": None, "delete": False})
                )
            else:
                temp_id = f"rb_role_{role.id}"
                recreated_role_temp_ids[role.id] = temp_id
                planned_roles.append(
                    role.model_copy(update={"id": None, "temp_id": temp_id, "delete": False})
                )
        else:
            planned_roles.append(role.model_copy(update={"delete": False}))

    for live_role in live_tree.roles:
        if live_role.id is None or live_role.id in claimed_live_role_ids:
            continue
        if live_role.is_default or live_role.managed or live_role.protected:
            continue
        planned_roles.append(live_role.model_copy(update={"temp_id": None, "delete": True}))

    # --- Categories ---
    live_cat_ids = {c.id for c in live_tree.categories if c.id is not None}
    claimed_live_cat_ids: set[int] = set()
    remapped_cat_ids: dict[int, int] = {}
    recreated_cat_temp_ids: dict[int, str] = {}

    for cat in target_tree.categories:
        if not cat.delete and cat.id is not None and cat.id in live_cat_ids:
            claimed_live_cat_ids.add(cat.id)

    planned_categories: list[CategorySchema] = []
    for cat in target_tree.categories:
        if cat.delete:
            continue
        overwrites = _rewrite_overwrites(
            cat.overwrites,
            live_role_ids=live_role_ids,
            remapped_role_ids=remapped_role_ids,
            recreated_role_temp_ids=recreated_role_temp_ids,
        )
        if cat.id is not None and cat.id in live_cat_ids:
            planned_categories.append(
                cat.model_copy(update={"temp_id": None, "overwrites": overwrites, "delete": False})
            )
        elif cat.id is not None:
            mapped_id = _resolve_persisted_id(
                cat.id,
                persisted_map=cat_lineage,
                live_ids=live_cat_ids,
                claimed_ids=claimed_live_cat_ids,
            )
            if mapped_id is not None:
                claimed_live_cat_ids.add(mapped_id)
                remapped_cat_ids[cat.id] = mapped_id
                planned_categories.append(
                    cat.model_copy(
                        update={
                            "id": mapped_id,
                            "temp_id": None,
                            "overwrites": overwrites,
                            "delete": False,
                        }
                    )
                )
            else:
                temp_id = f"rb_cat_{cat.id}"
                recreated_cat_temp_ids[cat.id] = temp_id
                planned_categories.append(
                    cat.model_copy(
                        update={
                            "id": None,
                            "temp_id": temp_id,
                            "overwrites": overwrites,
                            "delete": False,
                        }
                    )
                )
        else:
            planned_categories.append(
                cat.model_copy(update={"overwrites": overwrites, "delete": False})
            )

    for live_cat in live_tree.categories:
        if live_cat.id is None or live_cat.id in claimed_live_cat_ids or live_cat.protected:
            continue
        planned_categories.append(
            live_cat.model_copy(update={"temp_id": None, "overwrites": [], "delete": True})
        )

    # --- Channels ---
    live_chan_ids = {ch.id for ch in live_tree.channels if ch.id is not None}
    claimed_live_chan_ids: set[int] = set()

    for ch in target_tree.channels:
        if not ch.delete and ch.id is not None and ch.id in live_chan_ids:
            claimed_live_chan_ids.add(ch.id)

    planned_channels: list[ChannelSchema] = []
    for ch in target_tree.channels:
        if ch.delete:
            continue
        overwrites = _rewrite_overwrites(
            ch.overwrites,
            live_role_ids=live_role_ids,
            remapped_role_ids=remapped_role_ids,
            recreated_role_temp_ids=recreated_role_temp_ids,
        )

        next_cat_id: int | None = ch.category_id
        next_cat_temp_id: str | None = ch.category_temp_id
        if ch.category_id is not None:
            if ch.category_id in remapped_cat_ids:
                next_cat_id = remapped_cat_ids[ch.category_id]
                next_cat_temp_id = None
            elif ch.category_id in recreated_cat_temp_ids:
                next_cat_id = None
                next_cat_temp_id = recreated_cat_temp_ids[ch.category_id]
            elif ch.category_id not in live_cat_ids:
                next_cat_id = None
                next_cat_temp_id = None

        if ch.id is not None and ch.id in live_chan_ids:
            planned_channels.append(
                ch.model_copy(
                    update={
                        "temp_id": None,
                        "category_id": next_cat_id,
                        "category_temp_id": next_cat_temp_id,
                        "overwrites": overwrites,
                        "delete": False,
                    }
                )
            )
        elif ch.id is not None:
            mapped_id = _resolve_persisted_id(
                ch.id,
                persisted_map=chan_lineage,
                live_ids=live_chan_ids,
                claimed_ids=claimed_live_chan_ids,
            )
            if mapped_id is not None:
                claimed_live_chan_ids.add(mapped_id)
                planned_channels.append(
                    ch.model_copy(
                        update={
                            "id": mapped_id,
                            "temp_id": None,
                            "category_id": next_cat_id,
                            "category_temp_id": next_cat_temp_id,
                            "overwrites": overwrites,
                            "delete": False,
                        }
                    )
                )
            else:
                temp_id = f"rb_ch_{ch.id}"
                planned_channels.append(
                    ch.model_copy(
                        update={
                            "id": None,
                            "temp_id": temp_id,
                            "category_id": next_cat_id,
                            "category_temp_id": next_cat_temp_id,
                            "overwrites": overwrites,
                            "delete": False,
                        }
                    )
                )
        else:
            planned_channels.append(
                ch.model_copy(
                    update={
                        "category_id": next_cat_id,
                        "category_temp_id": next_cat_temp_id,
                        "overwrites": overwrites,
                        "delete": False,
                    }
                )
            )

    for live_ch in live_tree.channels:
        if live_ch.id is None or live_ch.id in claimed_live_chan_ids or live_ch.protected:
            continue
        planned_channels.append(
            live_ch.model_copy(
                update={
                    "temp_id": None,
                    "category_id": None,
                    "category_temp_id": None,
                    "overwrites": [],
                    "delete": True,
                }
            )
        )

    return GuildTreeSchema(
        guild_id=live_tree.guild_id,
        guild_name=target_tree.guild_name,
        roles=planned_roles,
        categories=planned_categories,
        channels=planned_channels,
    )
