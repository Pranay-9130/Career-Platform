"""Placement profile and academic change requests (AspirePath 2.0, P2).

Every number is nullable: null means "not told yet", never 0. Name, email, skills, links and resume
stay in their own tables and are not copied here.
"""
from sqlalchemy import JSON, Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, Uuid

from app.models.base import BaseUUIDModel

TWELFTH_ROUTES = ("12th", "diploma", "not_applicable")
PLACEMENT_STATUSES = ("looking", "placed", "higher_studies", "not_interested")
SCORE_SCALES = ("percent", "10", "5", "4")
VERIFICATION_STATES = ("self_reported", "pending", "verified")
CHANGE_STATUSES = ("pending", "approved", "rejected", "cancelled")

# Fields a college can verify. Once verified, the student changes them only through a request.
VERIFIABLE_FIELDS = (
    "degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "tenth_score", "tenth_scale",
    "twelfth_route", "twelfth_score", "twelfth_scale", "diploma_score", "diploma_scale",
    "active_backlogs", "historical_backlogs", "education_gap_months",
)


class PlacementProfile(BaseUUIDModel):
    __tablename__ = "placement_profiles"

    user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    # Copied from the approved college link on every save, never taken from the request.
    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    phone = Column(String(20), nullable=True)
    current_city = Column(String(120), nullable=True)
    degree = Column(String(100), nullable=True)
    branch = Column(String(120), nullable=True)
    specialization = Column(String(120), nullable=True)
    graduation_year = Column(Integer, nullable=True)
    cgpa = Column(Float, nullable=True)
    cgpa_scale = Column(String(10), nullable=True)
    tenth_score = Column(Float, nullable=True)
    tenth_scale = Column(String(10), nullable=True)
    twelfth_route = Column(String(20), nullable=True)
    twelfth_score = Column(Float, nullable=True)
    twelfth_scale = Column(String(10), nullable=True)
    diploma_score = Column(Float, nullable=True)
    diploma_scale = Column(String(10), nullable=True)
    active_backlogs = Column(Integer, nullable=True)
    historical_backlogs = Column(Integer, nullable=True)
    education_gap_months = Column(Integer, nullable=True)
    has_experience = Column(Boolean, nullable=True)
    resume_details = Column(JSON, nullable=True)
    resume_imported_at = Column(DateTime(timezone=True), nullable=True)
    placement_status = Column(String(20), nullable=True)
    preferences = Column(JSON, nullable=False, default=dict)
    verification = Column(JSON, nullable=False, default=dict)  # field -> self_reported | pending | verified
    wizard_step = Column(Integer, nullable=False, default=1)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class AcademicChangeRequest(BaseUUIDModel):
    """A student's change to a verified field. The verified value stays until a reviewer approves."""

    __tablename__ = "academic_change_requests"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    profile_id = Column(
        Uuid(as_uuid=True), ForeignKey("placement_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True, index=True
    )
    field = Column(String(40), nullable=False)
    old_value = Column(Text, nullable=True)  # JSON encoded
    new_value = Column(Text, nullable=True)  # JSON encoded
    note = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="pending", index=True)
    reason = Column(Text, nullable=True)
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
