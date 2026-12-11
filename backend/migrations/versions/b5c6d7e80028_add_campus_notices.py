"""add campus notices for one notice per event, drive and student

Revision ID: b5c6d7e80028
Revises: a4b5c6d70027
"""
from alembic import op
import sqlalchemy as sa


revision = "b5c6d7e80028"
down_revision = "a4b5c6d70027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "campus_notices" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "campus_notices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.String(length=200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_campus_notices_user_id", "campus_notices", ["user_id"])
    op.create_index("ix_campus_notices_key", "campus_notices", ["key"], unique=True)
    op.create_index("ix_campus_notices_created_at", "campus_notices", ["created_at"])


def downgrade() -> None:
    op.drop_table("campus_notices")
