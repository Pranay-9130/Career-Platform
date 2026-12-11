"""Colleges on the platform and the student and faculty links to them (AspirePath 2.0, P1).

Faculty rights come only from an approved FacultyMembership, never from a role or an email domain.
"""
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid

from app.models.base import BaseUUIDModel

INSTITUTION_STATUSES = ("draft", "approved", "disabled")
DOMAIN_KINDS = ("student", "faculty", "shared")
STUDENT_STATUSES = ("pending_email", "pending_approval", "approved", "rejected", "revoked")
FACULTY_STATUSES = ("pending_email", "pending_approval", "approved", "rejected", "revoked")
# A membership in one of these states holds its college email and roll number.
CLAIMING_STATUSES = ("pending_approval", "approved")


class Institution(BaseUUIDModel):
    __tablename__ = "institutions"

    name = Column(String(200), nullable=False)
    slug = Column(String(120), nullable=False, unique=True, index=True)
    status = Column(String(20), nullable=False, default="draft", index=True)
    # Off by default: every link needs an admin until the college confirms its domains.
    auto_link_enabled = Column(Boolean, nullable=False, default=False)
    grading_scale = Column(String(20), nullable=True)
    cgpa_rule = Column(Text, nullable=True)


class InstitutionDomain(BaseUUIDModel):
    __tablename__ = "institution_domains"

    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    domain = Column(String(255), nullable=False, unique=True, index=True)
    kind = Column(String(20), nullable=False, default="student")


class _EmailCheck:
    """College email proof shared by student and faculty links. Only a hash of the code is kept."""

    institutional_email = Column(String(255), nullable=False, index=True)
    otp_hash = Column(String(128), nullable=True)
    otp_expires_at = Column(DateTime(timezone=True), nullable=True)
    otp_sent_at = Column(DateTime(timezone=True), nullable=True)
    otp_attempts = Column(Integer, nullable=False, default=0)
    email_verified_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False, default="pending_email", index=True)
    reason = Column(Text, nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)


class StudentMembership(_EmailCheck, BaseUUIDModel):
    """One per student. Linking again replaces a pending, rejected or revoked link."""

    __tablename__ = "student_memberships"

    user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    roll_number = Column(String(40), nullable=False, index=True)
    consent_at = Column(DateTime(timezone=True), nullable=False)
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class FacultyMembership(_EmailCheck, BaseUUIDModel):
    __tablename__ = "faculty_memberships"
    __table_args__ = (UniqueConstraint("user_id", "institution_id", name="uq_faculty_memberships_user_institution"),)

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    designation = Column(String(120), nullable=False)
    proof_note = Column(Text, nullable=False, default="")
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
