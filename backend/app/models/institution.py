"""Colleges on the platform and the student and faculty links to them (AspirePath 2.0, P1).

Faculty rights come only from an approved FacultyMembership, never from a role or an email domain.
"""
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid, text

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
    institutional_otp_enabled = Column(Boolean, nullable=False, default=True, server_default="true")
    roster_enabled = Column(Boolean, nullable=False, default=False, server_default="false")
    manual_enabled = Column(Boolean, nullable=False, default=False, server_default="false")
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
    __table_args__ = (
        Index("uq_claiming_membership_roll", "institution_id", "roll_number", unique=True,
              postgresql_where=text("status IN ('pending_approval', 'approved')"),
              sqlite_where=text("status IN ('pending_approval', 'approved')")),
        Index("uq_claiming_membership_email", "institutional_email", unique=True,
              postgresql_where=text("status IN ('pending_approval', 'approved')"),
              sqlite_where=text("status IN ('pending_approval', 'approved')")),
    )

    user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    verification_route = Column(String(20), nullable=False, default="institutional", server_default="institutional")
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


CHANGE_TYPES = ("change_institution", "change_email", "change_roll")
CHANGE_STATUSES = ("pending_email", "pending_approval", "approved", "rejected", "cancelled")
OPEN_CHANGE_STATUSES = ("pending_email", "pending_approval")


class MembershipRequest(_EmailCheck, BaseUUIDModel):
    """A change to an approved student link. The link keeps its old values until an admin approves.

    `institutional_email` holds the new college email (the same as the old one when it does not change).
    """

    __tablename__ = "membership_requests"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    membership_id = Column(
        Uuid(as_uuid=True), ForeignKey("student_memberships.id", ondelete="CASCADE"), nullable=False, index=True
    )
    request_type = Column(String(30), nullable=False)
    old_institution_id = Column(Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    new_institution_id = Column(
        Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    old_email = Column(String(255), nullable=False)
    old_roll_number = Column(String(40), nullable=False)
    new_roll_number = Column(String(40), nullable=False, index=True)
    consent_at = Column(DateTime(timezone=True), nullable=False)
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class MembershipEvent(BaseUUIDModel):
    """History of one student or faculty link, shown to admins. Never holds codes or passwords."""

    __tablename__ = "membership_events"

    membership_kind = Column(String(10), nullable=False)  # student or faculty
    membership_id = Column(Uuid(as_uuid=True), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    event = Column(String(40), nullable=False)
    reason = Column(Text, nullable=True)
    details = Column(Text, nullable=True)


class RecoveryEmail(BaseUUIDModel):
    """A personal email that can reset the password after the college email stops working."""

    __tablename__ = "recovery_emails"

    user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    email = Column(String(255), nullable=True, index=True)  # verified address
    verified_at = Column(DateTime(timezone=True), nullable=True)
    pending_email = Column(String(255), nullable=True)
    otp_hash = Column(String(128), nullable=True)
    otp_expires_at = Column(DateTime(timezone=True), nullable=True)
    otp_sent_at = Column(DateTime(timezone=True), nullable=True)
    otp_attempts = Column(Integer, nullable=False, default=0)

COLLEGE_REQUEST_STATUSES = ("pending_email", "pending_approval", "approved", "rejected", "cancelled")
OPEN_COLLEGE_REQUEST_STATUSES = ("pending_email", "pending_approval")


class CollegeRequest(_EmailCheck, BaseUUIDModel):
    """A college asks to join AspirePath. The requester proves an official email, then an admin decides.

    Approval creates the college with its domains and makes the requester its first placement staff member.
    `institutional_email` holds the requester's official college email.
    """

    __tablename__ = "college_requests"

    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    college_name = Column(String(200), nullable=False)
    city = Column(String(120), nullable=False)
    state = Column(String(120), nullable=True)
    website = Column(String(255), nullable=True)
    domains = Column(Text, nullable=False)  # JSON list of cleaned domains
    designation = Column(String(120), nullable=False)
    phone = Column(String(30), nullable=True)
    student_count = Column(Integer, nullable=True)
    grading_scale = Column(String(20), nullable=True)
    note = Column(Text, nullable=True)
    institution_id = Column(Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    decided_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

class StudentRoster(BaseUUIDModel):
    __tablename__ = "student_roster"
    __table_args__ = (UniqueConstraint("institution_id", "roll_number", name="uq_roster_college_roll"),)

    institution_id = Column(Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    roll_number = Column(String(40), nullable=False)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False)
    degree = Column(String(120))
    branch = Column(String(120))
    section = Column(String(40))
    graduation_year = Column(Integer)
    active = Column(Boolean, nullable=False, default=True, server_default="true")
    claimed_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), unique=True)


class RosterAudit(BaseUUIDModel):
    __tablename__ = "roster_audits"

    institution_id = Column(Uuid(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    action = Column(String(40), nullable=False)
    details = Column(Text, nullable=False)
