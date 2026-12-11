"""add college link change requests, link history and recovery emails

Revision ID: e2f3a4b50025
Revises: d1e2f3a40024
"""
from alembic import op
import sqlalchemy as sa


revision = "e2f3a4b50025"
down_revision = "d1e2f3a40024"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def _otp():
    return [
        sa.Column("otp_hash", sa.String(length=128), nullable=True),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), nullable=False),
    ]


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "membership_requests" not in existing:
        op.create_table(
            "membership_requests",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("membership_id", sa.Uuid(), nullable=False),
            sa.Column("request_type", sa.String(length=30), nullable=False),
            sa.Column("old_institution_id", sa.Uuid(), nullable=True),
            sa.Column("new_institution_id", sa.Uuid(), nullable=False),
            sa.Column("old_email", sa.String(length=255), nullable=False),
            sa.Column("old_roll_number", sa.String(length=40), nullable=False),
            sa.Column("new_roll_number", sa.String(length=40), nullable=False),
            sa.Column("consent_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            sa.Column("institutional_email", sa.String(length=255), nullable=False),
            *_otp(),
            sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["membership_id"], ["student_memberships.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["old_institution_id"], ["institutions.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["new_institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("user_id", "membership_id", "new_institution_id", "new_roll_number",
                       "institutional_email", "status", "created_at"):
            op.create_index(f"ix_membership_requests_{column}", "membership_requests", [column])
    if "membership_events" not in existing:
        op.create_table(
            "membership_events",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("membership_kind", sa.String(length=10), nullable=False),
            sa.Column("membership_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("actor_id", sa.Uuid(), nullable=True),
            sa.Column("event", sa.String(length=40), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("details", sa.Text(), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("membership_id", "user_id", "created_at"):
            op.create_index(f"ix_membership_events_{column}", "membership_events", [column])
    if "recovery_emails" not in existing:
        op.create_table(
            "recovery_emails",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=True),
            sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("pending_email", sa.String(length=255), nullable=True),
            *_otp(),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_recovery_emails_user_id", "recovery_emails", ["user_id"], unique=True)
        op.create_index("ix_recovery_emails_email", "recovery_emails", ["email"])
        op.create_index("ix_recovery_emails_created_at", "recovery_emails", ["created_at"])


def downgrade() -> None:
    for table in ("recovery_emails", "membership_events", "membership_requests"):
        op.drop_table(table)
