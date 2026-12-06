"""add admin audit log, email campaigns and email opt-outs

Revision ID: b3c4d5e60022
Revises: a2b3c4d50021
"""
from alembic import op
import sqlalchemy as sa


revision = "b3c4d5e60022"
down_revision = "a2b3c4d50021"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "admin_audit_logs" not in existing:
        op.create_table(
            "admin_audit_logs",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("admin_id", sa.Uuid(), nullable=True),
            sa.Column("admin_email", sa.String(length=255), nullable=True),
            sa.Column("action", sa.String(length=200), nullable=False),
            sa.Column("target_id", sa.String(length=200), nullable=True),
            sa.Column("details", sa.JSON(), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["admin_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_admin_audit_logs_admin_id", "admin_audit_logs", ["admin_id"])
        op.create_index("ix_admin_audit_logs_action", "admin_audit_logs", ["action"])
        op.create_index("ix_admin_audit_logs_target_id", "admin_audit_logs", ["target_id"])
        op.create_index("ix_admin_audit_logs_created_at", "admin_audit_logs", ["created_at"])
    if "admin_email_campaigns" not in existing:
        op.create_table(
            "admin_email_campaigns",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("created_by", sa.Uuid(), nullable=True),
            sa.Column("subject", sa.String(length=200), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("audience", sa.JSON(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("total", sa.Integer(), nullable=False),
            sa.Column("sent", sa.Integer(), nullable=False),
            sa.Column("failed", sa.Integer(), nullable=False),
            *_timestamps(),
            sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_admin_email_campaigns_status", "admin_email_campaigns", ["status"])
        op.create_index("ix_admin_email_campaigns_created_at", "admin_email_campaigns", ["created_at"])
    if "email_opt_outs" not in existing:
        op.create_table(
            "email_opt_outs",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_email_opt_outs_user_id", "email_opt_outs", ["user_id"], unique=True)
        op.create_index("ix_email_opt_outs_created_at", "email_opt_outs", ["created_at"])


def downgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    for table in ("email_opt_outs", "admin_email_campaigns", "admin_audit_logs"):
        if table in existing:
            op.drop_table(table)
