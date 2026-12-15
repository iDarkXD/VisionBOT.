from app.api.rollback import build_rollback_plan
from app.schemas.structure import (
    CategorySchema,
    ChannelSchema,
    GuildTreeSchema,
    PermissionOverwriteSchema,
    RoleSchema,
)


def test_rollback_reuses_persisted_ids_after_renames_and_rewrites_dependencies() -> None:
    permissions = PermissionOverwriteSchema(target_type="role", target_id=200, allow=1024)
    snapshot = GuildTreeSchema(
        guild_id=100,
        guild_name="Server",
        roles=[RoleSchema(id=200, name="Staff")],
        categories=[CategorySchema(id=300, name="Internal", overwrites=[permissions])],
        channels=[ChannelSchema(id=400, name="notes", category_id=300, overwrites=[permissions])],
    )
    live = GuildTreeSchema(
        guild_id=100,
        guild_name="Server",
        roles=[
            RoleSchema(id=201, name="Renamed Staff"),
            RoleSchema(id=202, name="Staff", permissions=32, protected=True),
        ],
        categories=[CategorySchema(id=301, name="Renamed Internal")],
        channels=[ChannelSchema(id=402, name="renamed-notes", category_id=301)],
    )

    plan = build_rollback_plan(
        live,
        snapshot,
        persisted_role_map={200: 201},
        persisted_category_map={300: 301},
        persisted_channel_map={400: 401, 401: 402},
    )

    assert [(role.id, role.name, role.delete) for role in plan.roles] == [(201, "Staff", False)]
    assert [(category.id, category.delete) for category in plan.categories] == [(301, False)]
    assert [(channel.id, channel.category_id, channel.delete) for channel in plan.channels] == [
        (402, 301, False)
    ]
    for resource in [*plan.categories, *plan.channels]:
        assert resource.overwrites == [
            PermissionOverwriteSchema(target_type="role", target_id=201, allow=1024)
        ]

    restored = live.model_copy(
        update={
            "roles": [*plan.roles, live.roles[1]],
            "categories": plan.categories,
            "channels": plan.channels,
        }
    )
    repeated = build_rollback_plan(
        restored,
        snapshot,
        persisted_role_map={200: 201},
        persisted_category_map={300: 301},
        persisted_channel_map={400: 401, 401: 402},
    )
    assert repeated.roles == plan.roles
    assert repeated.categories == plan.categories
    assert repeated.channels == plan.channels


def test_rollback_does_not_adopt_a_homonymous_role_without_lineage() -> None:
    live_role = RoleSchema(id=201, name="Staff", permissions=32, protected=True)
    live = GuildTreeSchema(guild_id=100, guild_name="Server", roles=[live_role])
    snapshot = live.model_copy(update={"roles": [RoleSchema(id=200, name="Staff")]})

    plan = build_rollback_plan(live, snapshot)

    assert [(role.id, role.temp_id, role.delete) for role in plan.roles] == [
        (None, "rb_role_200", False)
    ]
