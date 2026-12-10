"""add job announcements

Revision ID: e5f6a7b8c031
Revises: d4e5f6a7b030
"""
from alembic import op
import sqlalchemy as sa


revision = "e5f6a7b8c031"
down_revision = "d4e5f6a7b030"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "job_announcements" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "job_announcements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("sent_by", sa.Uuid(), nullable=True),
        sa.Column("in_app", sa.Boolean(), nullable=False),
        sa.Column("in_app_count", sa.Integer(), nullable=False),
        sa.Column("email_campaign_id", sa.Uuid(), nullable=True),
        sa.Column("batches", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sent_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["email_campaign_id"], ["admin_email_campaigns.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("job_id", name="uq_job_announcements_job_id"),
    )
    op.create_index("ix_job_announcements_created_at", "job_announcements", ["created_at"])


def downgrade() -> None:
    if "job_announcements" in set(sa.inspect(op.get_bind()).get_table_names()):
        op.drop_table("job_announcements")
