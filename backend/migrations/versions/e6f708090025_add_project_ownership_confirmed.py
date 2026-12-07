"""record when a student confirms they may share a project

Revision ID: e6f708090025
Revises: d5e6f7080024
"""
from alembic import op
import sqlalchemy as sa


revision = "e6f708090025"
down_revision = "d5e6f7080024"
branch_labels = None
depends_on = None


def _columns():
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns("projects")}


def upgrade() -> None:
    if "ownership_confirmed_at" not in _columns():
        op.add_column("projects", sa.Column("ownership_confirmed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    if "ownership_confirmed_at" in _columns():
        with op.batch_alter_table("projects") as batch:
            batch.drop_column("ownership_confirmed_at")
