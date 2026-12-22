"""Campus placement drives, eligibility criteria and results (AspirePath 2.0, P3).

Campus drives live in their own table, not in `jobs`, so a drive can never show up in the public job
catalog, bookmarks, sitemap or recommendations by accident. Every query is scoped to one college.
"""
from sqlalchemy import (
    JSON, Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid,
)

from app.models.base import BaseUUIDModel

DRIVE_STATUSES = ("draft", "published", "closed", "cancelled")
RESULTS = ("eligible", "ineligible", "needs_review")
APPLICATION_STATUSES = ("interested", "withdrawn", "shortlisted", "not_shortlisted")
OUTCOMES = ("selected", "not_selected", "offer_declined", "absent")


class CampusDrive(BaseUUIDModel):
    __tablename__ = "campus_drives"

    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    company_name = Column(String(200), nullable=False)
    job_type = Column(String(30), nullable=False, default="Full-time")
    location = Column(String(150), nullable=True)
    compensation = Column(String(100), nullable=True)
    description = Column(Text, nullable=False, default="")
    deadline = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False, default="draft", index=True)
    criteria_version = Column(Integer, nullable=False, default=1)
    published_at = Column(DateTime(timezone=True), nullable=True)
    closed_at = Column(DateTime(timezone=True), nullable=True)
    last_screened_at = Column(DateTime(timezone=True), nullable=True)
    company_logo_url = Column(String(500), nullable=True)
    company_website = Column(String(500), nullable=True)
    recruiter_contact = Column(String(300), nullable=True)  # TPU-only; never sent to students
    employment_type = Column(String(40), nullable=True)
    drive_type = Column(String(40), nullable=True)
    work_mode = Column(String(40), nullable=True)
    vacancies = Column(Integer, nullable=True)
    service_agreement = Column(String(300), nullable=True)
    responsibilities = Column(Text, nullable=True)
    mandatory_skills = Column(JSON, nullable=True)
    preferred_skills = Column(JSON, nullable=True)
    notice_pdf_url = Column(String(500), nullable=True)
    registration_open_at = Column(DateTime(timezone=True), nullable=True)
    withdrawal_deadline = Column(DateTime(timezone=True), nullable=True)
    registration_cap = Column(Integer, nullable=True)
    rounds = Column(JSON, nullable=True)
    registration_method = Column(String(30), nullable=False, default="aspirepath", server_default="aspirepath")
    external_registration_url = Column(String(500), nullable=True)
    custom_questions = Column(JSON, nullable=True)
    required_documents = Column(JSON, nullable=True)
    consent_text = Column(Text, nullable=True)
    cancel_reason = Column(Text, nullable=True)


class EligibilityCriteria(BaseUUIDModel):
    """One version of a drive's rules. Null means no rule. A change makes a new version."""

    __tablename__ = "eligibility_criteria"
    __table_args__ = (UniqueConstraint("drive_id", "version", name="uq_eligibility_criteria_drive_version"),)

    drive_id = Column(Uuid(as_uuid=True), ForeignKey("campus_drives.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    degrees = Column(JSON, nullable=True)
    branches = Column(JSON, nullable=True)
    batches = Column(JSON, nullable=True)
    min_cgpa = Column(Float, nullable=True)
    cgpa_scale = Column(String(10), nullable=True)
    min_tenth = Column(Float, nullable=True)
    tenth_scale = Column(String(10), nullable=True)
    min_twelfth = Column(Float, nullable=True)
    twelfth_scale = Column(String(10), nullable=True)
    min_diploma = Column(Float, nullable=True)
    diploma_scale = Column(String(10), nullable=True)
    max_active_backlogs = Column(Integer, nullable=True)
    max_historical_backlogs = Column(Integer, nullable=True)
    max_gap_months = Column(Integer, nullable=True)
    mandatory_skills = Column(JSON, nullable=True)
    preferred_skills = Column(JSON, nullable=True)
    placed_student_policy = Column(String(40), nullable=True)
    additional_rules = Column(Text, nullable=True)
    enabled_criteria = Column(JSON, nullable=True)


class EligibilityResult(BaseUUIDModel):
    __tablename__ = "eligibility_results"
    __table_args__ = (
        UniqueConstraint("drive_id", "user_id", "criteria_version", name="uq_eligibility_results_drive_user_version"),
    )

    drive_id = Column(Uuid(as_uuid=True), ForeignKey("campus_drives.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    criteria_version = Column(Integer, nullable=False)
    result = Column(String(20), nullable=False, index=True)
    reasons = Column(JSON, nullable=False, default=list)
    evaluated_at = Column(DateTime(timezone=True), nullable=False)
    override_result = Column(String(20), nullable=True)
    override_reason = Column(Text, nullable=True)
    override_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    override_at = Column(DateTime(timezone=True), nullable=True)


class PlacementApplication(BaseUUIDModel):
    """A student's part in one campus drive: interest, shortlist and outcome."""

    __tablename__ = "placement_applications"
    __table_args__ = (UniqueConstraint("drive_id", "user_id", name="uq_placement_applications_drive_user"),)

    drive_id = Column(Uuid(as_uuid=True), ForeignKey("campus_drives.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="interested", index=True)
    interest_at = Column(DateTime(timezone=True), nullable=True)
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    outcome = Column(String(20), nullable=True)
    outcome_at = Column(DateTime(timezone=True), nullable=True)
    # Set when a rerun changes the student's result after they showed interest.
    needs_review = Column(Boolean, nullable=False, default=False)
    review_note = Column(Text, nullable=True)
    custom_answers = Column(JSON, nullable=True)
    round_results = Column(JSON, nullable=True)
    external_submitted_at = Column(DateTime(timezone=True), nullable=True)


class CampusNotice(BaseUUIDModel):
    """One row per sent campus notice, so each (event, drive, student) is told only once."""

    __tablename__ = "campus_notices"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    key = Column(String(200), nullable=False, unique=True, index=True)
