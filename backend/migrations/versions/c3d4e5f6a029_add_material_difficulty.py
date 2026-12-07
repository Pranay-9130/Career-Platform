"""add preparation material difficulty

Revision ID: c3d4e5f6a029
Revises: b2c3d4e5f028
"""
from alembic import op
import sqlalchemy as sa


revision = "c3d4e5f6a029"
down_revision = "b2c3d4e5f028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("preparation_materials")}
    if "difficulty" not in columns:
        with op.batch_alter_table("preparation_materials") as batch:
            batch.add_column(sa.Column("difficulty", sa.String(length=20), nullable=True))


def downgrade() -> None:
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("preparation_materials")}
    if "difficulty" in columns:
        with op.batch_alter_table("preparation_materials") as batch:
            batch.drop_column("difficulty")
