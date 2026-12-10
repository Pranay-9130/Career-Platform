"""add archived_at to preparation materials

Revision ID: f6a7b8c9d032
Revises: e5f6a7b8c031
"""
from alembic import op
import sqlalchemy as sa


revision = "f6a7b8c9d032"
down_revision = "e5f6a7b8c031"
branch_labels = None
depends_on = None


def _columns() -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns("preparation_materials")}


def upgrade() -> None:
    if "archived_at" not in _columns():
        op.add_column("preparation_materials", sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    if "archived_at" in _columns():
        op.drop_column("preparation_materials", "archived_at")
