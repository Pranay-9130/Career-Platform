"""add institutions, domains and student and faculty links

Revision ID: d1e2f3a40024
Revises: c4d5e6f70023
"""
from alembic import op
import sqlalchemy as sa


revision = "d1e2f3a40024"
down_revision = "c4d5e6f70023"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def _email_check():
    return [
        sa.Column("institutional_email", sa.String(length=255), nullable=False),
        sa.Column("otp_hash", sa.String(length=128), nullable=True),
        sa.Column("otp_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "institutions" not in existing:
        op.create_table(
            "institutions",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("name", sa.String(length=200), nullable=False),
            sa.Column("slug", sa.String(length=120), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("auto_link_enabled", sa.Boolean(), nullable=False),
            sa.Column("grading_scale", sa.String(length=20), nullable=True),
            sa.Column("cgpa_rule", sa.Text(), nullable=True),
            *_timestamps(),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_institutions_slug", "institutions", ["slug"], unique=True)
        op.create_index("ix_institutions_status", "institutions", ["status"])
        op.create_index("ix_institutions_created_at", "institutions", ["created_at"])
    if "institution_domains" not in existing:
        op.create_table(
            "institution_domains",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=False),
            sa.Column("domain", sa.String(length=255), nullable=False),
            sa.Column("kind", sa.String(length=20), nullable=False),
            *_timestamps(),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_institution_domains_domain", "institution_domains", ["domain"], unique=True)
        op.create_index("ix_institution_domains_institution_id", "institution_domains", ["institution_id"])
        op.create_index("ix_institution_domains_created_at", "institution_domains", ["created_at"])
    if "student_memberships" not in existing:
        op.create_table(
            "student_memberships",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=False),
            sa.Column("roll_number", sa.String(length=40), nullable=False),
            sa.Column("consent_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            *_email_check(),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_student_memberships_user_id", "student_memberships", ["user_id"], unique=True)
        op.create_index("ix_student_memberships_institution_id", "student_memberships", ["institution_id"])
        op.create_index("ix_student_memberships_roll_number", "student_memberships", ["roll_number"])
        op.create_index("ix_student_memberships_institutional_email", "student_memberships", ["institutional_email"])
        op.create_index("ix_student_memberships_status", "student_memberships", ["status"])
        op.create_index("ix_student_memberships_created_at", "student_memberships", ["created_at"])
    if "faculty_memberships" not in existing:
        op.create_table(
            "faculty_memberships",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=False),
            sa.Column("designation", sa.String(length=120), nullable=False),
            sa.Column("proof_note", sa.Text(), nullable=False),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            *_email_check(),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("user_id", "institution_id", name="uq_faculty_memberships_user_institution"),
        )
        op.create_index("ix_faculty_memberships_user_id", "faculty_memberships", ["user_id"])
        op.create_index("ix_faculty_memberships_institution_id", "faculty_memberships", ["institution_id"])
        op.create_index("ix_faculty_memberships_institutional_email", "faculty_memberships", ["institutional_email"])
        op.create_index("ix_faculty_memberships_status", "faculty_memberships", ["status"])
        op.create_index("ix_faculty_memberships_created_at", "faculty_memberships", ["created_at"])


def downgrade() -> None:
    for table in ("faculty_memberships", "student_memberships", "institution_domains", "institutions"):
        op.drop_table(table)
