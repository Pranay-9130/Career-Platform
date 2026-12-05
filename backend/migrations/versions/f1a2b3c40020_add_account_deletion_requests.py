"""add account_deletion_requests

Revision ID: f1a2b3c40020
Revises: e1f2a3b40019
"""
from alembic import op
import sqlalchemy as sa


revision = "f1a2b3c40020"
down_revision = "e1f2a3b40019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "account_deletion_requests" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "account_deletion_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("purge_after", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_account_deletion_requests_user_id", "account_deletion_requests", ["user_id"], unique=True)
    op.create_index("ix_account_deletion_requests_purge_after", "account_deletion_requests", ["purge_after"])
    op.create_index("ix_account_deletion_requests_created_at", "account_deletion_requests", ["created_at"])


def downgrade() -> None:
    if "account_deletion_requests" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("account_deletion_requests")
