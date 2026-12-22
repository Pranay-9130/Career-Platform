"""Create mock_tests, mock_test_participants, and mock_test_audit tables (CR-06).

Revision ID: b2c3d4e50034
Revises: a1b2c3d40033
"""
from alembic import op
from app.models.mock_test import MockTest, MockTestAudit, MockTestParticipant

revision = "b2c3d4e50034"
down_revision = "a1b2c3d40033"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    for model in (MockTest, MockTestParticipant, MockTestAudit):
        model.__table__.create(bind, checkfirst=True)


def downgrade():
    bind = op.get_bind()
    for model in (MockTestAudit, MockTestParticipant, MockTest):
        model.__table__.drop(bind, checkfirst=True)
