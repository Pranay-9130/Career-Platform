"""add platform settings

Revision ID: d4e5f6a7b030
Revises: c3d4e5f6a029
"""
from alembic import op
import sqlalchemy as sa


revision = "d4e5f6a7b030"
down_revision = "c3d4e5f6a029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "platform_settings" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "platform_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.String(length=60), nullable=False),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_platform_settings_key", "platform_settings", ["key"], unique=True)
    op.create_index("ix_platform_settings_created_at", "platform_settings", ["created_at"])


def downgrade() -> None:
    if "platform_settings" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("platform_settings")
