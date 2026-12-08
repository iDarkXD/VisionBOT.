from typing import Any

import pytest
from pydantic import ValidationError

from app.schemas.structure import GuildTreeSchema


def test_plan_round_trips_temporary_references() -> None:
    tree = GuildTreeSchema.model_validate(
        {
            "guild_id": 1,
            "guild_name": " Server ",
            "roles": [{"temp_id": "team", "name": "Team"}],
            "categories": [{"temp_id": "internal", "name": "Internal"}],
            "channels": [
                {
                    "temp_id": "general",
                    "name": "general",
                    "category_temp_id": "internal",
                    "overwrites": [{"target_type": "role", "target_temp_id": "team"}],
                }
            ],
        }
    )

    assert tree.guild_name == "Server"
    assert GuildTreeSchema.model_validate_json(tree.model_dump_json()) == tree


def test_json_round_trips_snowflakes_and_permission_masks_as_decimal_strings() -> None:
    snowflake = 9007199254740993
    mask = (1 << 54) + 1024
    tree = GuildTreeSchema.model_validate(
        {
            "guild_id": snowflake,
            "guild_name": "QA",
            "roles": [{"id": snowflake, "name": "@everyone", "permissions": mask}],
        }
    )
    data = tree.model_dump(mode="json")
    assert data["guild_id"] == str(snowflake)
    assert data["roles"][0]["id"] == str(snowflake)
    assert data["roles"][0]["permissions"] == str(mask)
    assert GuildTreeSchema.model_validate(data) == tree


@pytest.mark.parametrize(
    ("fields", "error"),
    [
        ({"unexpected": True}, "extra_forbidden"),
        ({"roles": [{"id": 2, "name": "Role", "extra": 3}]}, "extra_forbidden"),
        ({"roles": [{"name": "Role"}]}, "must specify a 'temp_id'"),
        ({"roles": [{"name": "Role", "temp_id": "r", "delete": True}]}, "existing 'id'"),
        ({"roles": [{"id": 2, "name": "A"}, {"id": 2, "name": "B"}]}, "Duplicate role id"),
        ({"categories": [{"name": "A", "delete": True}]}, "existing 'id'"),
        ({"channels": [{"name": "a", "id": 2, "category_temp_id": "c"}]}, "unknown category"),
        (
            {"channels": [{"name": "a", "id": 2, "category_id": 3, "category_temp_id": "c"}]},
            "cannot specify both",
        ),
        (
            {
                "categories": [
                    {"id": 2, "name": "A", "overwrites": [{"target_type": "role", "x": 1}]}
                ]
            },
            "extra_forbidden",
        ),
        (
            {
                "categories": [
                    {
                        "id": 2,
                        "name": "A",
                        "overwrites": [{"target_type": "member", "target_temp_id": "m"}],
                    }
                ]
            },
            "Member permission overwrites cannot",
        ),
        (
            {
                "channels": [
                    {
                        "id": 2,
                        "name": "a",
                        "overwrites": [{"target_type": "role", "target_temp_id": "unknown"}],
                    }
                ]
            },
            "unknown role",
        ),
    ],
)
def test_rejects_invalid_plan_data(fields: dict[str, Any], error: str) -> None:
    with pytest.raises(ValidationError, match=error):
        GuildTreeSchema.model_validate({"guild_id": 1, "guild_name": "Server", **fields})
