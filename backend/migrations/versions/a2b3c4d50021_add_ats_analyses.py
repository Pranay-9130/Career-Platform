"""add ats_analyses

Revision ID: a2b3c4d50021
Revises: f1a2b3c40020
"""
from alembic import op
import sqlalchemy as sa


revision = "a2b3c4d50021"
down_revision = "f1a2b3c40020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "ats_analyses" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "ats_analyses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=True),
        sa.Column("analysis_mode", sa.String(length=20), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("resume_title", sa.String(length=200), nullable=True),
        sa.Column("target_title", sa.String(length=200), nullable=True),
        sa.Column("job_excerpt", sa.Text(), nullable=True),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ats_analyses_user_id", "ats_analyses", ["user_id"])
    op.create_index("ix_ats_analyses_created_at", "ats_analyses", ["created_at"])


def downgrade() -> None:
    if "ats_analyses" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("ats_analyses")
