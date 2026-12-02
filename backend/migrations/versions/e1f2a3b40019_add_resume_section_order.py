"""add section_order to resumes

Revision ID: e1f2a3b40019
Revises: d0e1f2a30018
"""
from alembic import op
import sqlalchemy as sa


revision = "e1f2a3b40019"
down_revision = "d0e1f2a30018"
branch_labels = None
depends_on = None


def _resume_columns():
    inspector = sa.inspect(op.get_bind())
    if "resumes" not in set(inspector.get_table_names()):
        return None
    return {column["name"] for column in inspector.get_columns("resumes")}


def upgrade() -> None:
    columns = _resume_columns()
    if columns is not None and "section_order" not in columns:
        with op.batch_alter_table("resumes") as batch_op:
            batch_op.add_column(sa.Column("section_order", sa.JSON(), nullable=True))


def downgrade() -> None:
    columns = _resume_columns()
    if columns is not None and "section_order" in columns:
        with op.batch_alter_table("resumes") as batch_op:
            batch_op.drop_column("section_order")
