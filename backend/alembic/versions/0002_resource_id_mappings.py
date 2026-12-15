"""Add resource_id_mappings table for persistent rollback lineage.

Revision ID: 0002_resource_id_mappings
Revises: 0001_initial_schema
Create Date: 2026-12-08 18:50:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_resource_id_mappings"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "resource_id_mappings",
        sa.Column("guild_id", sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column("resource_kind", sa.String(length=16), nullable=False),
        sa.Column("source_id", sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column("current_id", sa.BigInteger(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["guild_id"], ["guilds.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("guild_id", "resource_kind", "source_id"),
    )
    op.create_index(
        "ix_resource_id_mappings_guild_current",
        "resource_id_mappings",
        ["guild_id", "resource_kind", "current_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_resource_id_mappings_guild_current", table_name="resource_id_mappings")
    op.drop_table("resource_id_mappings")
