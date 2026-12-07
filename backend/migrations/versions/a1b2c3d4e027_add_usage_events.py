"""add usage events

Revision ID: a1b2c3d4e027
Revises: f7080910a026
"""
from alembic import op
import sqlalchemy as sa


revision = "a1b2c3d4e027"
down_revision = "f7080910a026"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "usage_events" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "usage_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=40), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_usage_events_kind", "usage_events", ["kind"])
    op.create_index("ix_usage_events_user_id", "usage_events", ["user_id"])
    op.create_index("ix_usage_events_created_at", "usage_events", ["created_at"])


def downgrade() -> None:
    if "usage_events" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("usage_events")
