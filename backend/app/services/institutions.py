"""College linking for students and faculty (AspirePath 2.0, P1).

Rules:
- A college email is proved with a one-time code before anyone can approve the link.
- A matching domain never grants faculty rights; faculty always need an admin.
- Student links need an admin unless the college turned on auto link and the domain is a student domain.
- A college email or roll number held by an approved or waiting link cannot be claimed by another account.
- Changes to an approved link (college, email, roll number) go through a MembershipRequest; the link keeps
  its old values until an admin approves, and a college change moves the link in the same transaction.
- A student whose login is a college email is asked for a personal recovery email.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Union

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.institution import (
    CLAIMING_STATUSES,
    OPEN_CHANGE_STATUSES,
    FacultyMembership,
    Institution,
    InstitutionDomain,
    MembershipEvent,
    MembershipRequest,
    RecoveryEmail,
    StudentMembership,
    StudentRoster,
)
from app.models.notification import Notification
from app.models.user import User
from app.services.academic_names import standard_branch, standard_degree
from app.services.email_service import EmailService
from app.utils.otp import generate_secure_otp, hash_otp, verify_otp_hash

Membership = Union[StudentMembership, FacultyMembership]
CodeRow = Union[StudentMembership, FacultyMembership, MembershipRequest, RecoveryEmail]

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


async def _domains(db: AsyncSession, institution: Institution) -> list[tuple[str, str]]:
    return [
        (domain, kind)
        for domain, kind in (
            await db.execute(
                select(InstitutionDomain.domain, InstitutionDomain.kind)
                .where(InstitutionDomain.institution_id == institution.id)
                .order_by(InstitutionDomain.domain)
            )
        ).all()
    ]


async def domain_kind(db: AsyncSession, institution: Institution, email: str) -> Optional[str]:
    """Kind of the college domain the email belongs to. A subdomain (student.aurora.edu.in)
    counts as its college domain (aurora.edu.in); the closest match wins."""
    domain = email_domain(email)
    if not domain:
        return None
    best: Optional[tuple[str, str]] = None
    for saved, kind in await _domains(db, institution):
        if domain == saved or domain.endswith("." + saved):
            if best is None or len(saved) > len(best[0]):
                best = (saved, kind)
    return best[1] if best else None


async def wrong_domain_error(db: AsyncSession, institution: Institution, kinds: tuple, who: str) -> HTTPException:
    accepted = [domain for domain, kind in await _domains(db, institution) if kind in kinds]
    if not accepted:
        message = f"{institution.name} has no {who} email domain on AspirePath yet. Ask the AspirePath team to add it."
    else:
        message = f"Use your {institution.name} {who} email (ending in " + " or ".join(f"@{d}" for d in accepted) + ")."
    return HTTPException(status.HTTP_400_BAD_REQUEST, message)


async def _check_login_email(db: AsyncSession, user: User, email: str) -> None:
    # A college email that is someone else's login would let two accounts share one inbox.
    other = (
        await db.execute(select(User.id).where(User.email == email, User.id != user.id))
    ).scalar_one_or_none()
    if other:
        raise HTTPException(status.HTTP_409_CONFLICT, "This college email belongs to another account.")


async def _check_claim(db: AsyncSession, user_id, institution_id, email: str, roll: str) -> None:
    """A college email or roll number held by another account's link, or asked for in another
    account's change request that is waiting for an admin, cannot be claimed."""
    await db.execute(select(Institution.id).where(Institution.id == institution_id).with_for_update())
    linked = (
        await db.execute(
            select(StudentMembership.institutional_email).where(
                StudentMembership.user_id != user_id,
                StudentMembership.status.in_(CLAIMING_STATUSES),
                (StudentMembership.institutional_email == email)
                | and_(StudentMembership.institution_id == institution_id, StudentMembership.roll_number == roll),
            )
        )
    ).first()
    asked = (
        await db.execute(
            select(MembershipRequest.institutional_email).where(
                MembershipRequest.user_id != user_id,
                MembershipRequest.status == "pending_approval",
                (MembershipRequest.institutional_email == email)
                | and_(
                    MembershipRequest.new_institution_id == institution_id,
                    MembershipRequest.new_roll_number == roll,
                ),
            )
        )
    ).first()
    taken = linked or asked
    if taken:
        if taken[0] == email:
            raise HTTPException(status.HTTP_409_CONFLICT, "This college email is already linked to another account.")
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This roll number is already linked to another account. Contact your placement cell.",
        )


async def _check_student_claims(db: AsyncSession, row: StudentMembership) -> None:
    await _check_claim(db, row.user_id, row.institution_id, row.institutional_email, row.roll_number)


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


def log_event(
    db: AsyncSession, row: Membership, event: str, actor: Optional[User] = None,
    reason: Optional[str] = None, details: Optional[dict] = None,
) -> None:
    """Adds one line to the link's history. Never pass codes or passwords in details."""
    db.add(
        MembershipEvent(
            membership_kind="faculty" if isinstance(row, FacultyMembership) else "student",
            membership_id=row.id,
            user_id=row.user_id,
            actor_id=actor.id if actor else None,
            event=event,
            reason=reason,
            details=json.dumps(details, sort_keys=True) if details else None,
        )
    )


async def _send_code(
    db: AsyncSession, row: CodeRow, user: User, to_email: Optional[str] = None, purpose: str = "college_email"
) -> None:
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
        to_email=to_email or row.institutional_email,
        otp_code=code,
        recipient_name=user.full_name or "Student",
        purpose=purpose,
    )
    if not delivered:
        await db.rollback()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "We could not send the code. Try again soon.")
    await db.commit()


def _check_code(row: CodeRow, code: str) -> bool:
    """Returns True when the code is right. Counts wrong tries; raises when the code cannot be used."""
    waiting = getattr(row, "status", "pending_email") == "pending_email"
    if not waiting or not row.otp_hash:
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


def _mark_email_verified(row: Union[Membership, MembershipRequest]) -> None:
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
    db: AsyncSession, user: User, institution_id, college_email: str, roll_number: str, consent: bool, route: str = "institutional"
) -> StudentMembership:
    if not consent:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Please agree to share your details with your college.")
    institution = await approved_institution(db, institution_id)
    # Serialize new membership and roster decisions within a college, and per account.
    await db.execute(select(Institution.id).where(Institution.id == institution.id).with_for_update())
    await db.refresh(institution)
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    if route not in ("institutional", "roster", "manual"):
        raise HTTPException(422, "Invalid verification method.")
    if not getattr(institution, {"institutional": "institutional_otp_enabled", "roster": "roster_enabled", "manual": "manual_enabled"}[route]):
        raise HTTPException(403, "This verification method is disabled.")
    email = normalize_email(college_email) if route == "institutional" else normalize_email(user.email)
    roll = (roll_number or "").strip().upper()
    if not roll:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter your roll number.")
    if route == "institutional":
        if await domain_kind(db, institution, email) not in STUDENT_DOMAIN_KINDS:
            raise await wrong_domain_error(db, institution, STUDENT_DOMAIN_KINDS, "student")
        await _check_login_email(db, user, email)
    # A roster is only consulted after the login email is proven, so nobody can probe it with a guess.
    roster = await _roster_match(db, user, institution.id, roll) if route == "roster" and user.is_verified else None

    row = await get_student_membership(db, user)
    if row and row.status == "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your college link is already approved.")
    if row and row.status == "pending_approval":
        if row.institution_id == institution.id and await recover_verified_student_link(db, user, row):
            return row
        raise HTTPException(status.HTTP_409_CONFLICT, "Your college link is waiting for your placement team to review.")
    if row is None:
        row = StudentMembership(user_id=user.id, otp_attempts=0)
        db.add(row)
    elif row.status != "pending_email" or row.institutional_email != email:
        row.otp_sent_at = None  # a new request or a new address gets a code right away
    row.institution_id = institution.id
    row.verification_route = route
    row.institutional_email = email
    row.roll_number = roll
    row.consent_at = utcnow()
    row.status = "pending_email"
    row.reason = None
    row.email_verified_at = None
    row.decided_at = None
    row.decided_by = None
    try:
        await _check_student_claims(db, row)
    except HTTPException:
        if route != "institutional":
            raise HTTPException(409, "We could not verify your details. Contact your placement team.")
        raise
    if route != "institutional" and user.is_verified:
        if route == "manual" and institution.roster_enabled:
            roster = await _matching_unclaimed_roster(db, institution.id, roll, email, user.id)
        await _finish_login_email_route(db, row, user, roster)
        return row
    if _is_own_verified_login(user, email):
        # The sign-up already proved this inbox, so no second code is needed.
        await db.flush()
        log_event(db, row, "requested", user, details={"institution": institution.name, "roll_number": roll})
        await _finish_student_email_check(db, row, institution, user)
        return row
    await db.flush()
    log_event(db, row, "requested", user, details={"institution": institution.name, "roll_number": roll})
    await _send_code(db, row, user, purpose=_code_purpose(row))
    return row


def _code_purpose(row: StudentMembership) -> str:
    return "college_email" if row.verification_route == "institutional" else "login_email"


def _is_own_verified_login(user: User, email: str) -> bool:
    return bool(user.is_verified) and normalize_email(user.email) == email


ROSTER_MISMATCH = "We could not verify your details. Try manual review if available."


async def _roster_match(db: AsyncSession, user: User, institution_id, roll: str) -> StudentRoster:
    """The active roster record for this login email and roll number, or one generic refusal."""
    roster = (await db.execute(select(StudentRoster).where(
        StudentRoster.institution_id == institution_id,
        StudentRoster.roll_number == roll,
        StudentRoster.email == normalize_email(user.email),
        StudentRoster.active.is_(True),
    ).with_for_update())).scalar_one_or_none()
    prior = (await db.execute(select(StudentRoster.id).where(StudentRoster.claimed_user_id == user.id))).scalar_one_or_none()
    if not roster or roster.claimed_user_id not in (None, user.id) or (prior and prior != roster.id):
        raise HTTPException(status.HTTP_409_CONFLICT, ROSTER_MISMATCH)
    return roster


async def fill_profile_from_roster(db: AsyncSession, user: User, roster: StudentRoster) -> None:
    """Copies roster academics into empty profile fields, in the same standard names the profile form uses."""
    from app.services.campus_drives import rescreen_student
    from app.services.placement_profile import get_or_create

    profile = await get_or_create(db, user)
    values = {"degree": (standard_degree(roster.degree) or "")[:100], "branch": standard_branch(roster.branch),
              "graduation_year": roster.graduation_year}
    for field, value in values.items():
        if value and not getattr(profile, field):
            setattr(profile, field, value)
    await db.flush()
    await rescreen_student(db, user.id)


async def _finish_login_email_route(
    db: AsyncSession, row: StudentMembership, user: User, roster: Optional[StudentRoster]
) -> None:
    """Completes a roster or manual link once the student's own login email is proven."""
    _mark_email_verified(row)
    row.status = "approved" if roster else "pending_approval"
    if roster:
        row.verification_route = "roster"
        roster.claimed_user_id = user.id
        row.decided_at = utcnow()
    await db.flush()
    log_event(db, row, "auto_approved" if roster else "email_verified", user, reason=row.verification_route)
    if roster:
        await fill_profile_from_roster(db, user, roster)
    await db.commit()


async def _matching_unclaimed_roster(
    db: AsyncSession, institution_id, roll: str, email: str, user_id
) -> Optional[StudentRoster]:
    """Active roster record matching college, roll and verified email, unclaimed or already claimed by this user."""
    roster = (await db.execute(select(StudentRoster).where(
        StudentRoster.institution_id == institution_id,
        StudentRoster.roll_number == roll,
        StudentRoster.email == normalize_email(email),
        StudentRoster.active.is_(True),
    ).with_for_update())).scalar_one_or_none()
    if not roster or roster.claimed_user_id not in (None, user_id):
        return None
    prior = (await db.execute(select(StudentRoster.id).where(StudentRoster.claimed_user_id == user_id))).scalar_one_or_none()
    if prior and prior != roster.id:
        return None
    return roster


async def _verified_student_match(db, row: StudentMembership, institution: Institution, user: User):
    """A trusted student-only college domain or an exact active authorized roster match."""
    if row.email_verified_at is None or institution.status != "approved" or not user.is_active:
        return False, None
    institutional = row.verification_route == "institutional" and institution.institutional_otp_enabled
    trusted = institutional and await domain_kind(db, institution, row.institutional_email) == "student"
    # For personal-email routes, the proven address must still belong to the same account.
    personal = row.verification_route in ("roster", "manual") and user.is_verified and (
        normalize_email(user.email) == normalize_email(row.institutional_email)
    )
    roster = None
    if institution.roster_enabled and (institutional or personal):
        roster = await _matching_unclaimed_roster(db, institution.id, row.roll_number, row.institutional_email, user.id)
    return trusted or roster is not None, roster


async def _approve_verified_student(db, row, user, roster) -> None:
    row.status = "approved"
    row.decided_at = utcnow()
    row.reason = None
    row.decided_by = None
    if roster is not None:
        if row.verification_route == "manual":
            row.verification_route = "roster"
        roster.claimed_user_id = user.id
    log_event(db, row, "auto_approved", user, reason="roster_match" if roster else "student_domain")
    await db.flush()
    if roster is not None:
        await fill_profile_from_roster(db, user, roster)
    else:
        from app.services.campus_drives import rescreen_student
        await rescreen_student(db, user.id)


async def _finish_student_email_check(
    db: AsyncSession, row: StudentMembership, institution: Institution, user: User
) -> None:
    _mark_email_verified(row)
    matched, roster = await _verified_student_match(db, row, institution, user)
    if matched:
        await _approve_verified_student(db, row, user, roster)
    else:
        row.status = "pending_approval"
        log_event(db, row, "email_verified", user)
    await db.commit()


async def recover_verified_student_link(db: AsyncSession, user: User, row: StudentMembership) -> bool:
    """Recheck an older, consented, verified pending link without a platform-admin action."""
    if row.status != "pending_approval" or row.email_verified_at is None:
        return False
    institution = (await db.execute(select(Institution).where(Institution.id == row.institution_id)
        .with_for_update())).scalar_one_or_none()
    if not institution:
        return False
    await db.refresh(institution)
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    # Another request may have approved/rejected this while we waited on the college lock.
    await db.refresh(row, with_for_update=True)
    if row.status != "pending_approval" or row.email_verified_at is None:
        return False
    matched, roster = await _verified_student_match(db, row, institution, user)
    if not matched:
        return False
    try:
        await _check_student_claims(db, row)
    except HTTPException:
        return False
    await _approve_verified_student(db, row, user, roster)
    await db.commit()
    return True


async def resend_student_code(db: AsyncSession, user: User) -> StudentMembership:
    row = await get_student_membership(db, user)
    if not row or row.status != "pending_email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await _send_code(db, row, user, purpose=_code_purpose(row))
    return row


async def verify_student_link(db: AsyncSession, user: User, code: str) -> StudentMembership:
    row = await get_student_membership(db, user)
    if not row:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    if not _check_code(row, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    if row.verification_route in ("roster", "manual"):
        return await _verify_login_email_link(db, row, user)
    await _check_student_claims(db, row)
    institution = await approved_institution(db, row.institution_id)
    await _finish_student_email_check(db, row, institution, user)
    return row


async def _verify_login_email_link(db: AsyncSession, row: StudentMembership, user: User) -> StudentMembership:
    """The code reached the student's login inbox, so the account email is now verified for good."""
    if row.institutional_email != normalize_email(user.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "Your account email changed. Start the college link again.")
    account = await db.get(User, user.id)
    account.is_verified = True
    user.is_verified = True
    _mark_email_verified(row)
    await db.commit()

    institution = await approved_institution(db, row.institution_id)
    await db.execute(select(Institution.id).where(Institution.id == institution.id).with_for_update())
    await db.refresh(institution)
    route = row.verification_route
    try:
        if not (institution.roster_enabled if route == "roster" else institution.manual_enabled):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This verification method is disabled.")
        await _check_student_claims(db, row)
        roster = await _roster_match(db, user, institution.id, row.roll_number) if route == "roster" else None
        if route == "manual" and institution.roster_enabled:
            roster = await _matching_unclaimed_roster(db, institution.id, row.roll_number, row.institutional_email, user.id)
    except HTTPException as refused:
        reason = refused.detail if refused.status_code == status.HTTP_403_FORBIDDEN else ROSTER_MISMATCH
        row.status = "rejected"
        row.reason = reason
        row.decided_at = utcnow()
        log_event(db, row, "rejected", None, reason=reason)
        await db.commit()
        raise HTTPException(refused.status_code, reason)
    await _finish_login_email_route(db, row, user, roster)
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
        raise await wrong_domain_error(db, institution, FACULTY_DOMAIN_KINDS, "staff")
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
    await db.flush()
    log_event(db, row, "requested", user, details={"institution": institution.name, "designation": row.designation})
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
    log_event(db, row, "email_verified", user)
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


async def _claim(db: AsyncSession, model, row_id, statuses: tuple, admin: User) -> None:
    """Marks the row as being decided only if it is still waiting, so two decisions at once get 409."""
    claimed = await db.execute(
        update(model).where(model.id == row_id, model.status.in_(statuses))
        .values(decided_by=admin.id).execution_options(synchronize_session=False)
    )
    if claimed.rowcount != 1:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Someone has already decided this request.")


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
    await _claim(db, type(row), row.id, TRANSITIONS[action], admin)
    row.status = NEW_STATUS[action]
    row.reason = reason
    row.decided_by = admin.id
    row.decided_at = utcnow()
    log_event(db, row, NEW_STATUS[action], admin, reason)
    if action == "revoke" and isinstance(row, StudentMembership):
        await _cancel_open_changes(db, row.user_id, "The college link was removed.")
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
            link_url="/my-college",
        )
    )
    if action == "approve" and isinstance(row, StudentMembership):
        from app.services.campus_drives import rescreen_student

        await db.flush()
        await rescreen_student(db, row.user_id)
    await db.commit()
    return row


# ------------------------------------------------------------------ changes to an approved student link

async def open_change_request(db: AsyncSession, user_id) -> Optional[MembershipRequest]:
    return (
        await db.execute(
            select(MembershipRequest).where(
                MembershipRequest.user_id == user_id, MembershipRequest.status.in_(OPEN_CHANGE_STATUSES)
            )
        )
    ).scalars().first()


async def latest_change_request(db: AsyncSession, user_id) -> Optional[MembershipRequest]:
    return (
        await db.execute(
            select(MembershipRequest)
            .where(MembershipRequest.user_id == user_id)
            .order_by(MembershipRequest.created_at.desc())
            .limit(1)
        )
    ).scalars().first()


async def _cancel_open_changes(db: AsyncSession, user_id, reason: str) -> None:
    for request in (
        await db.execute(
            select(MembershipRequest).where(
                MembershipRequest.user_id == user_id, MembershipRequest.status.in_(OPEN_CHANGE_STATUSES)
            )
        )
    ).scalars():
        request.status = "cancelled"
        request.reason = reason
        request.otp_hash = None
        request.decided_at = utcnow()


def _change_type(link: StudentMembership, institution_id, email: str, roll: str) -> Optional[str]:
    if institution_id != link.institution_id:
        return "change_institution"
    if email != link.institutional_email:
        return "change_email"
    if roll != link.roll_number:
        return "change_roll"
    return None


async def start_change_request(
    db: AsyncSession, user: User, institution_id, college_email: str, roll_number: str, consent: bool
) -> MembershipRequest:
    if not consent:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Please agree to share your details with your college.")
    link = await get_student_membership(db, user)
    if not link or link.status != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "You can ask for a change once your college link is approved.")
    institution = await approved_institution(db, institution_id)
    if not institution.institutional_otp_enabled:
        raise HTTPException(403, "Institutional email verification is disabled; contact your placement team for changes.")
    email = normalize_email(college_email)
    roll = (roll_number or "").strip().upper()
    if not roll:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter your roll number.")
    change = _change_type(link, institution.id, email, roll)
    if change is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Nothing has changed.")
    if await domain_kind(db, institution, email) not in STUDENT_DOMAIN_KINDS:
        raise await wrong_domain_error(db, institution, STUDENT_DOMAIN_KINDS, "student")
    await _check_login_email(db, user, email)
    await _check_claim(db, user.id, institution.id, email, roll)

    # One open change at a time: a new request replaces the one still waiting.
    await _cancel_open_changes(db, user.id, "Replaced by a newer request.")
    request = MembershipRequest(
        user_id=user.id,
        membership_id=link.id,
        request_type=change,
        old_institution_id=link.institution_id,
        new_institution_id=institution.id,
        old_email=link.institutional_email,
        old_roll_number=link.roll_number,
        institutional_email=email,
        new_roll_number=roll,
        consent_at=utcnow(),
        otp_attempts=0,
        status="pending_email",
    )
    db.add(request)
    await db.flush()
    log_event(db, link, "change_requested", user, details={
        "type": change, "institution": institution.name, "college_email_changes": email != link.institutional_email,
        "roll_number": roll,
    })
    if email == link.institutional_email or _is_own_verified_login(user, email):
        _mark_email_verified(request)
        request.status = "pending_approval"
        await db.commit()
        return request
    await _send_code(db, request, user)
    return request


async def resend_change_code(db: AsyncSession, user: User) -> MembershipRequest:
    request = await open_change_request(db, user.id)
    if not request or request.status != "pending_email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await _send_code(db, request, user)
    return request


async def verify_change_request(db: AsyncSession, user: User, code: str) -> MembershipRequest:
    request = await open_change_request(db, user.id)
    if not request:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    if not _check_code(request, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    await _check_claim(db, user.id, request.new_institution_id, request.institutional_email, request.new_roll_number)
    _mark_email_verified(request)
    request.status = "pending_approval"
    link = await db.get(StudentMembership, request.membership_id)
    if link:
        log_event(db, link, "change_email_verified", user)
    await db.commit()
    return request


async def cancel_change_request(db: AsyncSession, user: User) -> MembershipRequest:
    request = await open_change_request(db, user.id)
    if not request:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no change waiting.")
    await _cancel_open_changes(db, user.id, "Cancelled by the student.")
    link = await db.get(StudentMembership, request.membership_id)
    if link:
        log_event(db, link, "change_cancelled", user)
    await db.commit()
    return request


async def decide_change(
    db: AsyncSession, request: MembershipRequest, action: str, reason: Optional[str], admin: User
) -> MembershipRequest:
    if action not in ("approve", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    if request.status != "pending_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This request is {request.status.replace('_', ' ')}.")
    reason = (reason or "").strip() or None
    if action == "reject" and not reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the person will see.")
    link = await db.get(StudentMembership, request.membership_id)
    if not link or link.status != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "The college link is no longer approved.")
    institution = await db.get(Institution, request.new_institution_id)
    if action == "approve":
        if not institution or institution.status != "approved":
            raise HTTPException(status.HTTP_409_CONFLICT, "Approve the college first.")
        await _check_claim(db, request.user_id, institution.id, request.institutional_email, request.new_roll_number)
    await _claim(db, MembershipRequest, request.id, ("pending_approval",), admin)
    if action == "approve":
        # Moving to another college ends access to the old one in the same commit.
        link.institution_id = institution.id
        link.verification_route = "institutional"
        link.institutional_email = request.institutional_email
        link.roll_number = request.new_roll_number
        link.consent_at = request.consent_at
        link.decided_by = admin.id
        link.decided_at = utcnow()
    request.status = "approved" if action == "approve" else "rejected"
    request.reason = reason
    request.decided_by = admin.id
    request.decided_at = utcnow()
    log_event(db, link, f"change_{request.status}", admin, reason, details={"type": request.request_type})
    college = institution.name if institution else "your college"
    db.add(
        Notification(
            user_id=request.user_id,
            title=(
                f"Your college details change for {college} is approved"
                if action == "approve" else "Your college details change was not approved"
            ),
            message=reason or "Your college link now shows the new details.",
            type="SUCCESS" if action == "approve" else "WARNING",
            link_url="/my-college",
        )
    )
    await db.commit()
    return request


# ------------------------------------------------------------------ sign-up suggestion and recovery email

async def suggested_institution(db: AsyncSession, user: User) -> Optional[Institution]:
    """The approved college whose student or shared domain matches the login email, if any."""
    return (
        await db.execute(
            select(Institution)
            .join(InstitutionDomain, InstitutionDomain.institution_id == Institution.id)
            .where(
                Institution.status == "approved",
                InstitutionDomain.domain == email_domain(normalize_email(user.email)),
                InstitutionDomain.kind.in_(STUDENT_DOMAIN_KINDS),
            )
        )
    ).scalars().first()


async def login_is_college_email(db: AsyncSession, user: User) -> bool:
    found = (
        await db.execute(
            select(InstitutionDomain.id).where(InstitutionDomain.domain == email_domain(normalize_email(user.email)))
        )
    ).first()
    return found is not None


async def get_recovery_email(db: AsyncSession, user: User) -> Optional[RecoveryEmail]:
    return (await db.execute(select(RecoveryEmail).where(RecoveryEmail.user_id == user.id))).scalar_one_or_none()


async def user_for_recovery_email(db: AsyncSession, email: str) -> Optional[User]:
    """The account whose verified recovery email this is. Used by forgot password."""
    return (
        await db.execute(
            select(User)
            .join(RecoveryEmail, RecoveryEmail.user_id == User.id)
            .where(RecoveryEmail.email == normalize_email(email), RecoveryEmail.verified_at.is_not(None))
        )
    ).scalars().first()


async def start_recovery_email(db: AsyncSession, user: User, address: str) -> RecoveryEmail:
    email = normalize_email(address)
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email) or len(email) > 255:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a valid email address.")
    if email == normalize_email(user.email):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use a different email from your login email.")
    if (await db.execute(select(InstitutionDomain.id).where(InstitutionDomain.domain == email_domain(email)))).first():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use a personal email, not a college email.")
    await _check_login_email(db, user, email)
    taken = (
        await db.execute(
            select(RecoveryEmail.id).where(
                RecoveryEmail.user_id != user.id, RecoveryEmail.email == email, RecoveryEmail.verified_at.is_not(None)
            )
        )
    ).first()
    if taken:
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already used by another account.")
    row = await get_recovery_email(db, user)
    if row is None:
        row = RecoveryEmail(user_id=user.id, otp_attempts=0)
        db.add(row)
    if row.pending_email != email:
        row.otp_sent_at = None  # a new address gets a code right away
    row.pending_email = email
    await _send_code(db, row, user, to_email=email, purpose="recovery_email")
    return row


async def resend_recovery_code(db: AsyncSession, user: User) -> RecoveryEmail:
    row = await get_recovery_email(db, user)
    if not row or not row.pending_email:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await _send_code(db, row, user, to_email=row.pending_email, purpose="recovery_email")
    return row


async def verify_recovery_email(db: AsyncSession, user: User, code: str) -> RecoveryEmail:
    row = await get_recovery_email(db, user)
    if not row or not row.pending_email:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    if not _check_code(row, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    taken = (
        await db.execute(
            select(RecoveryEmail.id).where(
                RecoveryEmail.user_id != user.id,
                RecoveryEmail.email == row.pending_email,
                RecoveryEmail.verified_at.is_not(None),
            )
        )
    ).first()
    if taken:
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already used by another account.")
    row.otp_hash = None
    row.otp_expires_at = None
    row.otp_attempts = 0
    row.verified_at = utcnow()
    row.email = row.pending_email
    row.pending_email = None
    await db.commit()
    return row


# ------------------------------------------------------------------ TPU faculty student link queue & recheck

def membership_state_token(row: StudentMembership) -> str:
    stamp = row.updated_at.isoformat() if row.updated_at else ""
    return f"{row.status}:{row.roll_number}:{row.institutional_email}:{stamp}"


async def faculty_student_links(
    db: AsyncSession,
    user: User,
    institution_id=None,
    status_filter: str = "pending_approval",
    q: str = "",
    limit: int = 50,
    offset: int = 0,
) -> dict:
    scope = await approved_faculty_institution_ids(db, user)
    if not scope:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only approved placement staff can review student links.")
    if institution_id is not None and institution_id not in scope:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
    target_ids = [institution_id] if institution_id is not None else scope

    query = (
        select(StudentMembership, User.full_name, User.email)
        .join(User, User.id == StudentMembership.user_id)
        .where(StudentMembership.institution_id.in_(target_ids))
    )
    if status_filter:
        query = query.where(StudentMembership.status == status_filter)
    needle = (q or "").strip().lower()
    if needle:
        query = query.where(
            StudentMembership.roll_number.contains(needle.upper())
            | User.full_name.ilike(f"%{needle}%")
            | StudentMembership.institutional_email.contains(needle)
        )
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        await db.execute(query.order_by(StudentMembership.created_at.desc()).limit(limit).offset(offset))
    ).all()
    college_names = {
        c.id: c.name
        for c in (await db.execute(select(Institution).where(Institution.id.in_(target_ids)))).scalars()
    }
    items = [
        {
            "id": row.id,
            "user_id": row.user_id,
            "user_name": full_name,
            "user_email": user_email,
            "institution_id": row.institution_id,
            "institution_name": college_names.get(row.institution_id, ""),
            "institutional_email": row.institutional_email,
            "roll_number": row.roll_number,
            "verification_route": row.verification_route,
            "email_verified_at": row.email_verified_at,
            "status": row.status,
            "reason": row.reason,
            "created_at": row.created_at,
            "state_token": membership_state_token(row),
        }
        for row, full_name, user_email in rows
    ]
    return {"items": items, "total": total}


async def faculty_decide_student_link(
    db: AsyncSession, user: User, membership_id, action: str, reason: Optional[str] = None
) -> StudentMembership:
    if action not in ("approve", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    scope = await approved_faculty_institution_ids(db, user)
    if not scope:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only approved placement staff can review student links.")
    row = await db.get(StudentMembership, membership_id)
    if not row or row.institution_id not in scope:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    return await decide(db, row, action, reason, user)


async def faculty_bulk_decide_student_links(
    db: AsyncSession,
    user: User,
    action: str,
    items: list,
    attestation: bool = False,
    reason: Optional[str] = None,
) -> dict:
    from app.services.campus_drives import notify_once, rescreen_student

    if action not in ("approve", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    scope = await approved_faculty_institution_ids(db, user)
    if not scope:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only approved placement staff can review student links.")
    if action == "approve" and not attestation:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Confirm that you reviewed the supporting evidence.")
    clean_reason = (reason or "").strip() or None
    if action == "reject" and not clean_reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the student will see.")
    if not items or len(items) > 100:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Select between 1 and 100 requests.")

    ids = [item["membership_id"] for item in items]
    rows = {
        row.id: row
        for row in (await db.execute(select(StudentMembership).where(StudentMembership.id.in_(ids)))).scalars()
    }
    inst_names = {
        inst.id: inst.name
        for inst in (await db.execute(select(Institution).where(Institution.id.in_(scope)))).scalars()
    }
    approved, skipped, failed, conflicting = [], [], [], []
    for item in items:
        mid = item["membership_id"]
        row = rows.get(mid)
        if not row or row.institution_id not in scope:
            failed.append({"id": str(mid), "reason": "Request not found in your college."})
            continue
        if row.status != "pending_approval":
            skipped.append({"id": str(mid), "reason": f"Already {row.status.replace('_', ' ')}."})
            continue
        if item.get("expected_state") and membership_state_token(row) != item["expected_state"]:
            conflicting.append({"id": str(mid), "reason": "Request changed since you loaded the list."})
            continue
        if action == "approve" and row.email_verified_at is None:
            skipped.append({"id": str(mid), "reason": "Email is not verified yet."})
            continue
        if action == "approve":
            try:
                await _check_student_claims(db, row)
            except HTTPException as exc:
                conflicting.append({"id": str(mid), "reason": str(exc.detail)})
                continue
        claimed = await db.execute(
            update(StudentMembership)
            .where(StudentMembership.id == row.id, StudentMembership.status == "pending_approval")
            .values(decided_by=user.id)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount != 1:
            conflicting.append({"id": str(mid), "reason": "Someone else just decided this request."})
            continue
        row.status = "approved" if action == "approve" else "rejected"
        row.reason = clean_reason
        row.decided_by = user.id
        row.decided_at = utcnow()
        log_event(db, row, row.status, user, clean_reason)
        college = inst_names.get(row.institution_id, "your college")
        await notify_once(
            db,
            row.user_id,
            f"membership:{row.id}:{row.status}:{row.decided_at.isoformat()}",
            f"Your college link to {college} is {'approved' if action == 'approve' else 'not approved'}",
            clean_reason or "You can now use the campus features for your college.",
            "SUCCESS" if action == "approve" else "WARNING",
            "/placement-profile" if action == "approve" else "/my-college",
        )
        if action == "approve":
            await db.flush()
            await rescreen_student(db, row.user_id)
        approved.append({"id": str(mid)})
    await db.commit()
    return {"approved": approved, "skipped": skipped, "failed": failed, "conflicting": conflicting}


async def recheck_pending_student_links(db: AsyncSession, institution_id=None) -> dict:
    """Re-evaluate pending verified student links; keep unresolved requests with TPU."""
    query = select(StudentMembership.id, StudentMembership.user_id).where(
        StudentMembership.status == "pending_approval",
        StudentMembership.email_verified_at.is_not(None),
    )
    if institution_id is not None:
        query = query.where(StudentMembership.institution_id == institution_id)
    pending = (await db.execute(query)).all()
    approved_count = 0
    remaining_count = 0
    for membership_id, user_id in pending:
        row = await db.get(StudentMembership, membership_id)
        user = await db.get(User, user_id)
        if row and user and await recover_verified_student_link(db, user, row):
            approved_count += 1
        else:
            remaining_count += 1
            await db.commit()
    return {"approved": approved_count, "remaining_for_tpu": remaining_count}
