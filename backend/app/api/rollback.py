"""Structural rollback planner reconciling live guild state back to a stored snapshot."""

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
    recreated_role_temp_ids: dict[int, str],
) -> list[PermissionOverwriteSchema]:
    """Rewrite overwrite role references to recreated temp_ids and drop unrecoverable roles."""
    rewritten: list[PermissionOverwriteSchema] = []
    for ow in overwrites:
        if ow.target_type == "member":
            rewritten.append(ow)
            continue

        if ow.target_id is not None:
            if ow.target_id in recreated_role_temp_ids:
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
            # Deleted managed/unrecoverable role references are omitted so DAG Phase 3/4 succeeds.
            continue

        if ow.target_temp_id is not None:
            rewritten.append(ow)

    return rewritten


def build_rollback_plan(
    live_tree: GuildTreeSchema,
    target_tree: GuildTreeSchema,
) -> GuildTreeSchema:
    """Compute a complete 6-phase DAG plan to restore live_tree to target_tree.

    - Roles, categories, and channels present in target_tree that were deleted from live_tree
      are converted into creation specs (`id=None`, deterministic `temp_id`), and all
      `category_id` / `overwrites.target_id` references are rewritten to their `temp_id`.
    - Unprotected roles, categories, and channels added to live_tree after target_tree was
      captured are appended with `delete=True` so Phase 6 safely purges them.
    """
    live_role_ids = {r.id for r in live_tree.roles if r.id is not None}
    target_role_ids = {r.id for r in target_tree.roles if r.id is not None and not r.delete}

    recreated_role_temp_ids: dict[int, str] = {}
    planned_roles: list[RoleSchema] = []

    for role in target_tree.roles:
        if role.delete:
            continue
        if role.id is not None and role.id not in live_role_ids:
            if role.is_default or role.managed:
                continue
            temp_id = f"rb_role_{role.id}"
            recreated_role_temp_ids[role.id] = temp_id
            planned_roles.append(
                role.model_copy(
                    update={
                        "id": None,
                        "temp_id": temp_id,
                        "delete": False,
                    }
                )
            )
        else:
            planned_roles.append(role.model_copy(update={"temp_id": None, "delete": False}))

    for live_role in live_tree.roles:
        if live_role.id is None or live_role.id in target_role_ids:
            continue
        if live_role.is_default or live_role.managed or live_role.protected:
            continue
        planned_roles.append(live_role.model_copy(update={"temp_id": None, "delete": True}))

    live_cat_ids = {c.id for c in live_tree.categories if c.id is not None}
    target_cat_ids = {c.id for c in target_tree.categories if c.id is not None and not c.delete}

    recreated_cat_temp_ids: dict[int, str] = {}
    planned_categories: list[CategorySchema] = []

    for cat in target_tree.categories:
        if cat.delete:
            continue
        overwrites = _rewrite_overwrites(
            cat.overwrites,
            live_role_ids=live_role_ids,
            recreated_role_temp_ids=recreated_role_temp_ids,
        )
        if cat.id is not None and cat.id not in live_cat_ids:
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
                cat.model_copy(
                    update={
                        "temp_id": None,
                        "overwrites": overwrites,
                        "delete": False,
                    }
                )
            )

    for live_cat in live_tree.categories:
        if live_cat.id is None or live_cat.id in target_cat_ids or live_cat.protected:
            continue
        planned_categories.append(
            live_cat.model_copy(update={"temp_id": None, "overwrites": [], "delete": True})
        )

    live_chan_ids = {ch.id for ch in live_tree.channels if ch.id is not None}
    target_chan_ids = {ch.id for ch in target_tree.channels if ch.id is not None and not ch.delete}

    planned_channels: list[ChannelSchema] = []

    for ch in target_tree.channels:
        if ch.delete:
            continue
        overwrites = _rewrite_overwrites(
            ch.overwrites,
            live_role_ids=live_role_ids,
            recreated_role_temp_ids=recreated_role_temp_ids,
        )

        next_cat_id: int | None = ch.category_id
        next_cat_temp_id: str | None = ch.category_temp_id
        if ch.category_id is not None:
            if ch.category_id in recreated_cat_temp_ids:
                next_cat_id = None
                next_cat_temp_id = recreated_cat_temp_ids[ch.category_id]
            elif ch.category_id not in live_cat_ids:
                next_cat_id = None
                next_cat_temp_id = None

        if ch.id is not None and ch.id not in live_chan_ids:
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
                        "temp_id": None,
                        "category_id": next_cat_id,
                        "category_temp_id": next_cat_temp_id,
                        "overwrites": overwrites,
                        "delete": False,
                    }
                )
            )

    for live_ch in live_tree.channels:
        if live_ch.id is None or live_ch.id in target_chan_ids or live_ch.protected:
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
