"""add project is_featured

Revision ID: b2c3d4e5f028
Revises: a1b2c3d4e027
"""
from alembic import op
import sqlalchemy as sa


revision = "b2c3d4e5f028"
down_revision = "a1b2c3d4e027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("projects")}
    if "is_featured" in columns:
        return
    with op.batch_alter_table("projects") as batch:
        batch.add_column(sa.Column("is_featured", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index("ix_projects_is_featured", "projects", ["is_featured"])


def downgrade() -> None:
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("projects")}
    if "is_featured" not in columns:
        return
    op.drop_index("ix_projects_is_featured", table_name="projects")
    with op.batch_alter_table("projects") as batch:
        batch.drop_column("is_featured")
