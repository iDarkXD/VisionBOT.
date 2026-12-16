"""Add moderation_cases table for numbered moderation records and strikes.

Revision ID: 0003_moderation_cases
Revises: 0002_resource_id_mappings
Create Date: 2026-12-16 05:55:00+00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_moderation_cases"
down_revision: str | None = "0002_resource_id_mappings"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "moderation_cases",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("guild_id", sa.BigInteger(), nullable=False),
        sa.Column("case_number", sa.Integer(), nullable=False),
        sa.Column("target_user_id", sa.BigInteger(), nullable=False),
        sa.Column("moderator_id", sa.BigInteger(), nullable=True),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("strikes", sa.Integer(), server_default="1", nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "details",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["guild_id"], ["guilds.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("guild_id", "case_number", name="uq_mod_cases_guild_number"),
    )
    op.create_index(
        "ix_mod_cases_guild_created",
        "moderation_cases",
        ["guild_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_mod_cases_guild_target",
        "moderation_cases",
        ["guild_id", "target_user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_mod_cases_guild_target", table_name="moderation_cases")
    op.drop_index("ix_mod_cases_guild_created", table_name="moderation_cases")
    op.drop_table("moderation_cases")
