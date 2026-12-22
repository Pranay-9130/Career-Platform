"""Drive-linked and standalone mock tests, participation, reviews, and audit (AspirePath 2.0, CR-06)."""
from sqlalchemy import (
    JSON, Column, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid,
)

from app.models.base import BaseUUIDModel

MOCK_TEST_MODES = ("offline", "external", "hosted")
MOCK_TEST_STATUSES = ("draft", "published", "closed")
PARTICIPANT_STATUSES = ("accepted", "withdrawn", "attended", "absent")
RESULT_STATES = ("draft", "published")


class MockTest(BaseUUIDModel):
    __tablename__ = "mock_tests"

    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    drive_id = Column(
        Uuid(as_uuid=True), ForeignKey("campus_drives.id", ondelete="CASCADE"), nullable=True, index=True
    )
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False, default="")
    instructions = Column(Text, nullable=False, default="")
    attachment_url = Column(String(500), nullable=True)
    mode = Column(String(20), nullable=False, default="offline")
    start_at = Column(DateTime(timezone=True), nullable=True)
    end_at = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, nullable=False, default=60)
    venue_or_link = Column(String(500), nullable=True)
    max_score = Column(Float, nullable=False, default=100.0)
    pass_score = Column(Float, nullable=True)
    accept_deadline = Column(DateTime(timezone=True), nullable=True)
    withdraw_deadline = Column(DateTime(timezone=True), nullable=True)
    audience = Column(JSON, nullable=False, default=dict)
    status = Column(String(20), nullable=False, default="draft", index=True)
    published_at = Column(DateTime(timezone=True), nullable=True)


class MockTestParticipant(BaseUUIDModel):
    __tablename__ = "mock_test_participants"
    __table_args__ = (UniqueConstraint("test_id", "user_id", name="uq_mock_test_participants_test_user"),)

    test_id = Column(Uuid(as_uuid=True), ForeignKey("mock_tests.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="accepted", index=True)
    score = Column(Float, nullable=True)
    review = Column(Text, nullable=True)
    feedback = Column(Text, nullable=True)
    weak_areas = Column(Text, nullable=True)
    improvements = Column(Text, nullable=True)
    result_state = Column(String(20), nullable=False, default="draft", index=True)
    published_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    published_at = Column(DateTime(timezone=True), nullable=True)
    accepted_at = Column(DateTime(timezone=True), nullable=True)


class MockTestAudit(BaseUUIDModel):
    __tablename__ = "mock_test_audit"

    test_id = Column(Uuid(as_uuid=True), ForeignKey("mock_tests.id", ondelete="CASCADE"), nullable=False, index=True)
    participant_id = Column(
        Uuid(as_uuid=True), ForeignKey("mock_test_participants.id", ondelete="CASCADE"), nullable=True, index=True
    )
    actor_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(40), nullable=False)
    old_values = Column(JSON, nullable=True)
    new_values = Column(JSON, nullable=True)
    correction_reason = Column(Text, nullable=True)
