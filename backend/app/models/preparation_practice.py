"""Versioned preparation content and durable student practice sessions."""

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint, Uuid
from app.models.base import BaseUUIDModel


class PreparationQuestion(BaseUUIDModel):
    __tablename__ = "preparation_questions"
    __table_args__ = (UniqueConstraint("item_key", "version", name="uq_preparation_item_version"),)

    item_key = Column(String(80), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    domain = Column(String(100), nullable=False, index=True)
    content = Column(JSON, nullable=False)
    published = Column(Boolean, nullable=False, default=True)
    source = Column(String(255), nullable=False)


class PreparationAttempt(BaseUUIDModel):
    __tablename__ = "preparation_attempts"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role_name = Column(String(120), nullable=False)
    mode = Column(String(30), nullable=False)
    domain = Column(String(100), nullable=True)
    items = Column(JSON, nullable=False)
    answers = Column(JSON, nullable=False, default=dict)
    result = Column(JSON, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    daily_key = Column(String(10), nullable=True)


class PreparationInterview(BaseUUIDModel):
    __tablename__ = "preparation_interviews"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role_name = Column(String(120), nullable=False)
    interview_type = Column(String(30), nullable=False)
    prompts = Column(JSON, nullable=False)
    responses = Column(JSON, nullable=False, default=dict)
    feedback = Column(JSON, nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)


class PreparationCompanyTrack(BaseUUIDModel):
    __tablename__ = "preparation_company_tracks"

    company = Column(String(150), nullable=False)
    role_name = Column(String(120), nullable=False)
    source = Column(String(500), nullable=False)
    reviewed_on = Column(String(10), nullable=False)
    checklist = Column(JSON, nullable=False)
    published = Column(Boolean, nullable=False, default=True)


class PreparationQuestionReport(BaseUUIDModel):
    __tablename__ = "preparation_question_reports"
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    item_key = Column(String(80), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    note = Column(String(500), nullable=False)
    resolved = Column(Boolean, nullable=False, default=False)


class DrivePreparationPlan(BaseUUIDModel):
    __tablename__ = "drive_preparation_plans"
    drive_id = Column(Uuid(as_uuid=True), ForeignKey("campus_drives.id", ondelete="CASCADE"), nullable=False, unique=True)
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    checklist = Column(JSON, nullable=False)


class CodingPracticeResult(BaseUUIDModel):
    __tablename__ = "coding_practice_results"
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id = Column(String(80), nullable=False)
    language = Column(String(20), nullable=False)
    passed = Column(Integer, nullable=False)
    total = Column(Integer, nullable=False)
    outcomes = Column(JSON, nullable=False)
