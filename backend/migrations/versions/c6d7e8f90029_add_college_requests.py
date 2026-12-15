"""add college requests so colleges can ask to join

Revision ID: c6d7e8f90029
Revises: b5c6d7e80028
"""
from alembic import op
import sqlalchemy as sa


revision = "c6d7e8f90029"
down_revision = "b5c6d7e80028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if "college_requests" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "college_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("college_name", sa.String(length=200), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("state", sa.String(length=120), nullable=True),
        sa.Column("website", sa.String(length=255), nullable=True),
        sa.Column("domains", sa.Text(), nullable=False),
        sa.Column("designation", sa.String(length=120), nullable=False),
        sa.Column("phone", sa.String(length=30), nullable=True),
        sa.Column("student_count", sa.Integer(), nullable=True),
        sa.Column("grading_scale", sa.String(length=20), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("institution_id", sa.Uuid(), nullable=True),
        sa.Column("decided_by", sa.Uuid(), nullable=True),
        sa.Column("institutional_email", sa.String(length=255), nullable=False),
        sa.Column("otp_hash", sa.String(length=128), nullable=True),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_college_requests_user_id", "college_requests", ["user_id"])
    op.create_index("ix_college_requests_status", "college_requests", ["status"])
    op.create_index("ix_college_requests_institutional_email", "college_requests", ["institutional_email"])
    op.create_index("ix_college_requests_created_at", "college_requests", ["created_at"])


def downgrade() -> None:
    op.drop_table("college_requests")
