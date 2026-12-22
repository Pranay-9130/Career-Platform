"""Add verification policies, career session history and preparation practice.

Revision ID: e8f9a0b10031
Revises: d7e8f9a00030
"""
from alembic import op
import sqlalchemy as sa

revision = "e8f9a0b10031"
down_revision = "d7e8f9a00030"
branch_labels = None
depends_on = None


def _tables():
    # The model tables have no dependencies on each other and use existing users/institutions.
    from app.models.institution import StudentRoster, RosterAudit
    from app.models.career_discovery import CareerAssessmentArchive
    from app.models.preparation_practice import (
        PreparationQuestion, PreparationAttempt, PreparationInterview, PreparationCompanyTrack, PreparationQuestionReport, DrivePreparationPlan,
    )
    return [model.__table__ for model in (
        StudentRoster, RosterAudit, CareerAssessmentArchive,
        PreparationQuestion, PreparationAttempt, PreparationInterview, PreparationCompanyTrack, PreparationQuestionReport, DrivePreparationPlan,
    )]


def _columns():
    return {
        "institutions": [
            sa.Column("institutional_otp_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("roster_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("manual_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        ],
        "student_memberships": [sa.Column("verification_route", sa.String(20), nullable=False, server_default="institutional")],
        "student_career_discoveries": [
            sa.Column("assessment_session", sa.String(36)),
            sa.Column("assessment_version", sa.String(20)),
            sa.Column("assessment_keys", sa.JSON()),
            sa.Column("challenge_results", sa.JSON()),
        ],
    }


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table, columns in _columns().items():
        existing = {column["name"] for column in inspector.get_columns(table)}
        for column in columns:
            if column.name not in existing:
                op.add_column(table, column)
    for table in _tables():
        table.create(bind, checkfirst=True)
    from app.models.institution import StudentMembership
    for index in StudentMembership.__table__.indexes:
        if index.name in ("uq_claiming_membership_roll", "uq_claiming_membership_email"):
            index.create(bind, checkfirst=True)


def downgrade():
    bind = op.get_bind()
    from app.models.institution import StudentMembership
    for index in StudentMembership.__table__.indexes:
        if index.name in ("uq_claiming_membership_roll", "uq_claiming_membership_email"):
            index.drop(bind, checkfirst=True)
    for table in reversed(_tables()):
        table.drop(bind, checkfirst=True)
    for table, columns in _columns().items():
        existing = {column["name"] for column in sa.inspect(bind).get_columns(table)}
        with op.batch_alter_table(table) as batch:
            for column in columns:
                if column.name in existing:
                    batch.drop_column(column.name)
