"""College linking for students and faculty (AspirePath 2.0, P1).

Rules:
- A college email is proved with a one-time code before anyone can approve the link.
- A matching domain never grants faculty rights; faculty always need an admin.
- Student links need an admin unless the college turned on auto link and the domain is a student domain.
- A college email or roll number held by an approved or waiting link cannot be claimed by another account.
"""
import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Union

from fastapi import HTTPException, status
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.institution import (
    CLAIMING_STATUSES,
    FacultyMembership,
    Institution,
    InstitutionDomain,
    StudentMembership,
)
from app.models.notification import Notification
from app.models.user import User
from app.services.email_service import EmailService
from app.utils.otp import generate_secure_otp, hash_otp, verify_otp_hash

Membership = Union[StudentMembership, FacultyMembership]

DOMAIN_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
# Personal mail providers can never be a college domain.
PUBLIC_MAIL_DOMAINS = {
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com",
    "icloud.com", "me.com", "proton.me", "protonmail.com", "rediffmail.com", "aol.com", "zoho.com",
}
STUDENT_DOMAIN_KINDS = ("student", "shared")
FACULTY_DOMAIN_KINDS = ("faculty", "shared")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: Optional[datetime]) -> Optional[datetime]:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def normalize_email(value: str) -> str:
    return (value or "").strip().lower()


def email_domain(email: str) -> str:
    return email.rsplit("@", 1)[-1] if "@" in email else ""


def clean_domain(value: str) -> str:
    domain = (value or "").strip().lower().lstrip("@")
    if len(domain) > 255 or not DOMAIN_RE.match(domain):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a domain like aurora.edu.in.")
    if domain in PUBLIC_MAIL_DOMAINS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Personal mail domains cannot be college domains.")
    return domain


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    return slug[:120] or "college"


async def approved_institution(db: AsyncSession, institution_id) -> Institution:
    institution = await db.get(Institution, institution_id)
    if not institution or institution.status != "approved":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
    return institution


async def domain_kind(db: AsyncSession, institution: Institution, email: str) -> Optional[str]:
    row = (
        await db.execute(
            select(InstitutionDomain.kind).where(
                InstitutionDomain.institution_id == institution.id,
                InstitutionDomain.domain == email_domain(email),
            )
        )
    ).scalar_one_or_none()
    return row


async def _check_login_email(db: AsyncSession, user: User, email: str) -> None:
    # A college email that is someone else's login would let two accounts share one inbox.
    other = (
        await db.execute(select(User.id).where(User.email == email, User.id != user.id))
    ).scalar_one_or_none()
    if other:
        raise HTTPException(status.HTTP_409_CONFLICT, "This college email belongs to another account.")


async def _check_student_claims(db: AsyncSession, row: StudentMembership) -> None:
    taken = (
        await db.execute(
            select(StudentMembership.institutional_email, StudentMembership.roll_number).where(
                StudentMembership.user_id != row.user_id,
                StudentMembership.status.in_(CLAIMING_STATUSES),
                (StudentMembership.institutional_email == row.institutional_email)
                | and_(
                    StudentMembership.institution_id == row.institution_id,
                    StudentMembership.roll_number == row.roll_number,
                ),
            )
        )
    ).first()
    if taken:
        if taken.institutional_email == row.institutional_email:
            raise HTTPException(status.HTTP_409_CONFLICT, "This college email is already linked to another account.")
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This roll number is already linked to another account. Contact your placement cell.",
        )


async def _check_faculty_claims(db: AsyncSession, row: FacultyMembership) -> None:
    taken = (
        await db.execute(
            select(FacultyMembership.id).where(
                FacultyMembership.user_id != row.user_id,
                FacultyMembership.status.in_(CLAIMING_STATUSES),
                FacultyMembership.institutional_email == row.institutional_email,
            )
        )
    ).first()
    if taken:
        raise HTTPException(status.HTTP_409_CONFLICT, "This college email is already linked to another account.")


async def _send_code(db: AsyncSession, row: Membership, user: User) -> None:
    sent_at = _aware(row.otp_sent_at)
    cooldown = timedelta(seconds=int(settings.OTP_RESEND_COOLDOWN_SECONDS))
    if sent_at and utcnow() - sent_at < cooldown:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Wait a minute before asking for a new code.")
    code = generate_secure_otp()
    row.otp_hash = hash_otp(code)
    row.otp_sent_at = utcnow()
    row.otp_expires_at = utcnow() + timedelta(minutes=int(settings.OTP_EXPIRE_MINUTES))
    row.otp_attempts = 0
    await db.flush()
    delivered = await EmailService.send_otp_email(
        to_email=row.institutional_email,
        otp_code=code,
        recipient_name=user.full_name or "Student",
        purpose="college_email",
    )
    if not delivered:
        await db.rollback()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "We could not send the code. Try again soon.")
    await db.commit()


def _check_code(row: Membership, code: str) -> bool:
    """Returns True when the code is right. Counts wrong tries; raises when the code cannot be used."""
    if row.status != "pending_email" or not row.otp_hash:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    if row.otp_attempts >= int(settings.OTP_MAX_ATTEMPTS):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong codes. Send a new code.")
    expires = _aware(row.otp_expires_at)
    if not expires or expires < utcnow():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This code has expired. Send a new code.")
    if not verify_otp_hash((code or "").strip(), row.otp_hash):
        row.otp_attempts = (row.otp_attempts or 0) + 1
        return False
    return True


def _mark_email_verified(row: Membership) -> None:
    row.otp_hash = None
    row.otp_expires_at = None
    row.otp_attempts = 0
    row.email_verified_at = utcnow()


# ------------------------------------------------------------------ students

async def get_student_membership(db: AsyncSession, user: User) -> Optional[StudentMembership]:
    return (
        await db.execute(select(StudentMembership).where(StudentMembership.user_id == user.id))
    ).scalar_one_or_none()


async def start_student_link(
    db: AsyncSession, user: User, institution_id, college_email: str, roll_number: str, consent: bool
) -> StudentMembership:
    if not consent:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Please agree to share your details with your college.")
    institution = await approved_institution(db, institution_id)
    email = normalize_email(college_email)
    roll = (roll_number or "").strip().upper()
    if not roll:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter your roll number.")
    if await domain_kind(db, institution, email) not in STUDENT_DOMAIN_KINDS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Use your {institution.name} student email.")
    await _check_login_email(db, user, email)

    row = await get_student_membership(db, user)
    if row and row.status == "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your college link is already approved.")
    if row and row.status == "pending_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your college link is waiting for approval.")
    if row is None:
        row = StudentMembership(user_id=user.id, otp_attempts=0)
        db.add(row)
    elif row.status != "pending_email" or row.institutional_email != email:
        row.otp_sent_at = None  # a new request or a new address gets a code right away
    row.institution_id = institution.id
    row.institutional_email = email
    row.roll_number = roll
    row.consent_at = utcnow()
    row.status = "pending_email"
    row.reason = None
    row.email_verified_at = None
    row.decided_at = None
    row.decided_by = None
    await _check_student_claims(db, row)
    await _send_code(db, row, user)
    return row


async def resend_student_code(db: AsyncSession, user: User) -> StudentMembership:
    row = await get_student_membership(db, user)
    if not row or row.status != "pending_email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await _send_code(db, row, user)
    return row


async def verify_student_link(db: AsyncSession, user: User, code: str) -> StudentMembership:
    row = await get_student_membership(db, user)
    if not row:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    if not _check_code(row, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    await _check_student_claims(db, row)
    institution = await approved_institution(db, row.institution_id)
    _mark_email_verified(row)
    kind = await domain_kind(db, institution, row.institutional_email)
    if institution.auto_link_enabled and kind == "student":
        row.status = "approved"
        row.decided_at = utcnow()
    else:
        row.status = "pending_approval"
    await db.commit()
    return row


# ------------------------------------------------------------------ faculty

async def list_faculty_memberships(db: AsyncSession, user: User) -> list[FacultyMembership]:
    return list(
        (
            await db.execute(
                select(FacultyMembership)
                .where(FacultyMembership.user_id == user.id)
                .order_by(FacultyMembership.created_at.desc())
            )
        ).scalars()
    )


async def start_faculty_request(
    db: AsyncSession, user: User, institution_id, college_email: str, designation: str, proof_note: str
) -> FacultyMembership:
    institution = await approved_institution(db, institution_id)
    email = normalize_email(college_email)
    if await domain_kind(db, institution, email) not in FACULTY_DOMAIN_KINDS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Use your {institution.name} staff email.")
    await _check_login_email(db, user, email)

    row = (
        await db.execute(
            select(FacultyMembership).where(
                FacultyMembership.user_id == user.id, FacultyMembership.institution_id == institution.id
            )
        )
    ).scalar_one_or_none()
    if row and row.status in CLAIMING_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a faculty request for this college.")
    if row is None:
        row = FacultyMembership(user_id=user.id, institution_id=institution.id, otp_attempts=0)
        db.add(row)
    elif row.status != "pending_email" or row.institutional_email != email:
        row.otp_sent_at = None
    row.institutional_email = email
    row.designation = designation.strip()
    row.proof_note = (proof_note or "").strip()
    row.status = "pending_email"
    row.reason = None
    row.email_verified_at = None
    row.decided_at = None
    row.decided_by = None
    await _check_faculty_claims(db, row)
    await _send_code(db, row, user)
    return row


async def _own_faculty_row(db: AsyncSession, user: User, membership_id) -> FacultyMembership:
    row = await db.get(FacultyMembership, membership_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    return row


async def resend_faculty_code(db: AsyncSession, user: User, membership_id) -> FacultyMembership:
    row = await _own_faculty_row(db, user, membership_id)
    if row.status != "pending_email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await _send_code(db, row, user)
    return row


async def verify_faculty_request(db: AsyncSession, user: User, membership_id, code: str) -> FacultyMembership:
    row = await _own_faculty_row(db, user, membership_id)
    if not _check_code(row, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    await _check_faculty_claims(db, row)
    _mark_email_verified(row)
    row.status = "pending_approval"  # a domain match never makes someone faculty
    await db.commit()
    return row


async def approved_faculty_institution_ids(db: AsyncSession, user: User) -> list:
    """The only source of faculty rights. Campus routes must scope every query to these ids."""
    return list(
        (
            await db.execute(
                select(FacultyMembership.institution_id)
                .join(Institution, Institution.id == FacultyMembership.institution_id)
                .where(
                    FacultyMembership.user_id == user.id,
                    FacultyMembership.status == "approved",
                    Institution.status == "approved",
                )
            )
        ).scalars()
    )


# ------------------------------------------------------------------ admin decisions

TRANSITIONS = {
    "approve": ("pending_approval",),
    "reject": ("pending_approval",),
    "revoke": ("approved",),
}
NEW_STATUS = {"approve": "approved", "reject": "rejected", "revoke": "revoked"}


async def decide(db: AsyncSession, row: Membership, action: str, reason: Optional[str], admin: User) -> Membership:
    if action not in TRANSITIONS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    if row.status not in TRANSITIONS[action]:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This request is {row.status.replace('_', ' ')}.")
    reason = (reason or "").strip() or None
    if action in ("reject", "revoke") and not reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the person will see.")
    institution = await db.get(Institution, row.institution_id)
    if action == "approve":
        if not institution or institution.status != "approved":
            raise HTTPException(status.HTTP_409_CONFLICT, "Approve the college first.")
        if isinstance(row, StudentMembership):
            await _check_student_claims(db, row)
        else:
            await _check_faculty_claims(db, row)
    row.status = NEW_STATUS[action]
    row.reason = reason
    row.decided_by = admin.id
    row.decided_at = utcnow()
    who = "faculty access" if isinstance(row, FacultyMembership) else "college link"
    college = institution.name if institution else "your college"
    titles = {
        "approve": f"Your {who} to {college} is approved",
        "reject": f"Your {who} to {college} was not approved",
        "revoke": f"Your {who} to {college} was removed",
    }
    message = reason or "You can now use the campus features for your college."
    db.add(
        Notification(
            user_id=row.user_id,
            title=titles[action],
            message=message,
            type="SUCCESS" if action == "approve" else "WARNING",
            link_url="/student/institution",
        )
    )
    await db.commit()
    return row
