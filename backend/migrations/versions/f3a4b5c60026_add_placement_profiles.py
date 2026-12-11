"""add placement profiles and academic change requests

Revision ID: f3a4b5c60026
Revises: e2f3a4b50025
"""
from alembic import op
import sqlalchemy as sa


revision = "f3a4b5c60026"
down_revision = "e2f3a4b50025"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "placement_profiles" not in existing:
        op.create_table(
            "placement_profiles",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=True),
            sa.Column("phone", sa.String(length=20), nullable=True),
            sa.Column("current_city", sa.String(length=120), nullable=True),
            sa.Column("degree", sa.String(length=100), nullable=True),
            sa.Column("branch", sa.String(length=120), nullable=True),
            sa.Column("specialization", sa.String(length=120), nullable=True),
            sa.Column("graduation_year", sa.Integer(), nullable=True),
            sa.Column("cgpa", sa.Float(), nullable=True),
            sa.Column("cgpa_scale", sa.String(length=10), nullable=True),
            sa.Column("tenth_score", sa.Float(), nullable=True),
            sa.Column("tenth_scale", sa.String(length=10), nullable=True),
            sa.Column("twelfth_route", sa.String(length=20), nullable=True),
            sa.Column("twelfth_score", sa.Float(), nullable=True),
            sa.Column("twelfth_scale", sa.String(length=10), nullable=True),
            sa.Column("diploma_score", sa.Float(), nullable=True),
            sa.Column("diploma_scale", sa.String(length=10), nullable=True),
            sa.Column("active_backlogs", sa.Integer(), nullable=True),
            sa.Column("historical_backlogs", sa.Integer(), nullable=True),
            sa.Column("education_gap_months", sa.Integer(), nullable=True),
            sa.Column("has_experience", sa.Boolean(), nullable=True),
            sa.Column("placement_status", sa.String(length=20), nullable=True),
            sa.Column("preferences", sa.JSON(), nullable=False),
            sa.Column("verification", sa.JSON(), nullable=False),
            sa.Column("wizard_step", sa.Integer(), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_placement_profiles_user_id", "placement_profiles", ["user_id"], unique=True)
        op.create_index("ix_placement_profiles_institution_id", "placement_profiles", ["institution_id"])
        op.create_index("ix_placement_profiles_created_at", "placement_profiles", ["created_at"])
    if "academic_change_requests" not in existing:
        op.create_table(
            "academic_change_requests",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("profile_id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=True),
            sa.Column("field", sa.String(length=40), nullable=False),
            sa.Column("old_value", sa.Text(), nullable=True),
            sa.Column("new_value", sa.Text(), nullable=True),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["profile_id"], ["placement_profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("user_id", "profile_id", "institution_id", "status", "created_at"):
            op.create_index(f"ix_academic_change_requests_{column}", "academic_change_requests", [column])


def downgrade() -> None:
    for table in ("academic_change_requests", "placement_profiles"):
        op.drop_table(table)
