"""add project reports

Revision ID: f7080910a026
Revises: e6f708090025
"""
from alembic import op
import sqlalchemy as sa


revision = "f7080910a026"
down_revision = "e6f708090025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "project_reports" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "project_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("reporter_id", sa.Uuid(), nullable=True),
        sa.Column("reason", sa.String(length=30), nullable=False),
        sa.Column("details", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column("resolved_by_id", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reporter_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["resolved_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_project_reports_project_id", "project_reports", ["project_id"])
    op.create_index("ix_project_reports_reporter_id", "project_reports", ["reporter_id"])
    op.create_index("ix_project_reports_status", "project_reports", ["status"])
    op.create_index("ix_project_reports_created_at", "project_reports", ["created_at"])


def downgrade() -> None:
    if "project_reports" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("project_reports")
