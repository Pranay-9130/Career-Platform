"""Add CR-05 campus drive workflow, criteria, override, and round result columns.

Revision ID: a1b2c3d40033
Revises: f9a0b1c20032
"""
from alembic import op
import sqlalchemy as sa

revision = "a1b2c3d40033"
down_revision = "f9a0b1c20032"
branch_labels = None
depends_on = None


def _cols(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def _add(table: str, col: sa.Column) -> None:
    if col.name not in _cols(table):
        op.add_column(table, col)


def _drop(table: str, name: str) -> None:
    if name in _cols(table):
        op.drop_column(table, name)


def upgrade():
    for col in (
        sa.Column("company_logo_url", sa.String(500), nullable=True),
        sa.Column("company_website", sa.String(500), nullable=True),
        sa.Column("recruiter_contact", sa.String(300), nullable=True),
        sa.Column("employment_type", sa.String(40), nullable=True),
        sa.Column("drive_type", sa.String(40), nullable=True),
        sa.Column("work_mode", sa.String(40), nullable=True),
        sa.Column("vacancies", sa.Integer(), nullable=True),
        sa.Column("service_agreement", sa.String(300), nullable=True),
        sa.Column("responsibilities", sa.Text(), nullable=True),
        sa.Column("mandatory_skills", sa.JSON(), nullable=True),
        sa.Column("preferred_skills", sa.JSON(), nullable=True),
        sa.Column("notice_pdf_url", sa.String(500), nullable=True),
        sa.Column("registration_open_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("withdrawal_deadline", sa.DateTime(timezone=True), nullable=True),
        sa.Column("registration_cap", sa.Integer(), nullable=True),
        sa.Column("rounds", sa.JSON(), nullable=True),
        sa.Column("registration_method", sa.String(30), nullable=False, server_default="aspirepath"),
        sa.Column("external_registration_url", sa.String(500), nullable=True),
        sa.Column("custom_questions", sa.JSON(), nullable=True),
        sa.Column("required_documents", sa.JSON(), nullable=True),
        sa.Column("consent_text", sa.Text(), nullable=True),
        sa.Column("cancel_reason", sa.Text(), nullable=True),
    ):
        _add("campus_drives", col)

    for col in (
        sa.Column("mandatory_skills", sa.JSON(), nullable=True),
        sa.Column("preferred_skills", sa.JSON(), nullable=True),
        sa.Column("placed_student_policy", sa.String(40), nullable=True),
        sa.Column("additional_rules", sa.Text(), nullable=True),
        sa.Column("enabled_criteria", sa.JSON(), nullable=True),
    ):
        _add("eligibility_criteria", col)

    for col in (
        sa.Column("override_result", sa.String(20), nullable=True),
        sa.Column("override_reason", sa.Text(), nullable=True),
        sa.Column("override_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("override_at", sa.DateTime(timezone=True), nullable=True),
    ):
        _add("eligibility_results", col)

    for col in (
        sa.Column("custom_answers", sa.JSON(), nullable=True),
        sa.Column("round_results", sa.JSON(), nullable=True),
        sa.Column("external_submitted_at", sa.DateTime(timezone=True), nullable=True),
    ):
        _add("placement_applications", col)


def downgrade():
    for name in ("external_submitted_at", "round_results", "custom_answers"):
        _drop("placement_applications", name)
    for name in ("override_at", "override_by", "override_reason", "override_result"):
        _drop("eligibility_results", name)
    for name in ("enabled_criteria", "additional_rules", "placed_student_policy", "preferred_skills", "mandatory_skills"):
        _drop("eligibility_criteria", name)
    for name in (
        "cancel_reason", "consent_text", "required_documents", "custom_questions",
        "external_registration_url", "registration_method", "rounds", "registration_cap",
        "withdrawal_deadline", "registration_open_at", "notice_pdf_url", "preferred_skills",
        "mandatory_skills", "responsibilities", "service_agreement", "vacancies",
        "work_mode", "drive_type", "employment_type", "recruiter_contact",
        "company_website", "company_logo_url",
    ):
        _drop("campus_drives", name)
