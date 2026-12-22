"""Persist isolated coding grading summaries.

Revision ID: f9a0b1c20032
Revises: e8f9a0b10031
"""
from alembic import op
from app.models.preparation_practice import CodingPracticeResult

revision = "f9a0b1c20032"
down_revision = "e8f9a0b10031"
branch_labels = None
depends_on = None


def upgrade():
    CodingPracticeResult.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    CodingPracticeResult.__table__.drop(op.get_bind(), checkfirst=True)
