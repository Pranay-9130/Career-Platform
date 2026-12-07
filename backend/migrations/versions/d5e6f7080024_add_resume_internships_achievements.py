"""add internships and achievements to builder resumes

Revision ID: d5e6f7080024
Revises: b3c4d5e60022
"""
from alembic import op
import sqlalchemy as sa


revision = "d5e6f7080024"
down_revision = "b3c4d5e60022"
branch_labels = None
depends_on = None

NEW_COLUMNS = ("internships", "achievements")


def upgrade() -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("resumes")}
    for name in NEW_COLUMNS:
        if name not in existing:
            op.add_column("resumes", sa.Column(name, sa.JSON(), nullable=True))


def downgrade() -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("resumes")}
    with op.batch_alter_table("resumes") as batch:
        for name in NEW_COLUMNS:
            if name in existing:
                batch.drop_column(name)
