"""add campus drives, eligibility criteria, results and placement applications

Revision ID: a4b5c6d70027
Revises: f3a4b5c60026
"""
from alembic import op
import sqlalchemy as sa


revision = "a4b5c6d70027"
down_revision = "f3a4b5c60026"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def _indexes(table, columns):
    for column in columns:
        op.create_index(f"ix_{table}_{column}", table, [column])


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "campus_drives" not in existing:
        op.create_table(
            "campus_drives",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("institution_id", sa.Uuid(), nullable=False),
            sa.Column("created_by", sa.Uuid(), nullable=True),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("company_name", sa.String(length=200), nullable=False),
            sa.Column("job_type", sa.String(length=30), nullable=False),
            sa.Column("location", sa.String(length=150), nullable=True),
            sa.Column("compensation", sa.String(length=100), nullable=True),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("deadline", sa.DateTime(timezone=True), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("criteria_version", sa.Integer(), nullable=False),
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_screened_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["institution_id"], ["institutions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        _indexes("campus_drives", ("institution_id", "status", "created_at"))
    if "eligibility_criteria" not in existing:
        op.create_table(
            "eligibility_criteria",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("drive_id", sa.Uuid(), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("created_by", sa.Uuid(), nullable=True),
            sa.Column("degrees", sa.JSON(), nullable=True),
            sa.Column("branches", sa.JSON(), nullable=True),
            sa.Column("batches", sa.JSON(), nullable=True),
            sa.Column("min_cgpa", sa.Float(), nullable=True),
            sa.Column("cgpa_scale", sa.String(length=10), nullable=True),
            sa.Column("min_tenth", sa.Float(), nullable=True),
            sa.Column("tenth_scale", sa.String(length=10), nullable=True),
            sa.Column("min_twelfth", sa.Float(), nullable=True),
            sa.Column("twelfth_scale", sa.String(length=10), nullable=True),
            sa.Column("min_diploma", sa.Float(), nullable=True),
            sa.Column("diploma_scale", sa.String(length=10), nullable=True),
            sa.Column("max_active_backlogs", sa.Integer(), nullable=True),
            sa.Column("max_historical_backlogs", sa.Integer(), nullable=True),
            sa.Column("max_gap_months", sa.Integer(), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["drive_id"], ["campus_drives.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("drive_id", "version", name="uq_eligibility_criteria_drive_version"),
        )
        _indexes("eligibility_criteria", ("drive_id", "created_at"))
    if "eligibility_results" not in existing:
        op.create_table(
            "eligibility_results",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("drive_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("criteria_version", sa.Integer(), nullable=False),
            sa.Column("result", sa.String(length=20), nullable=False),
            sa.Column("reasons", sa.JSON(), nullable=False),
            sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
            *_timestamps(),
            sa.ForeignKeyConstraint(["drive_id"], ["campus_drives.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "drive_id", "user_id", "criteria_version", name="uq_eligibility_results_drive_user_version"
            ),
        )
        _indexes("eligibility_results", ("drive_id", "user_id", "result", "created_at"))
    if "placement_applications" not in existing:
        op.create_table(
            "placement_applications",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("drive_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("interest_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("outcome", sa.String(length=20), nullable=True),
            sa.Column("outcome_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("needs_review", sa.Boolean(), nullable=False),
            sa.Column("review_note", sa.Text(), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["drive_id"], ["campus_drives.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("drive_id", "user_id", name="uq_placement_applications_drive_user"),
        )
        _indexes("placement_applications", ("drive_id", "user_id", "status", "created_at"))


def downgrade() -> None:
    for table in ("placement_applications", "eligibility_results", "eligibility_criteria", "campus_drives"):
        op.drop_table(table)
