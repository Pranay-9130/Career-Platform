"""Colleges asking to join AspirePath.

Rules:
- The requester proves an official college email with a one-time code before an admin sees the request.
- The email must be on one of the domains the request lists, and personal mail domains are refused.
- A domain that already belongs to a college, or to another open request, cannot be claimed again.
- Only an admin approves. Approval creates the college (approved) with its domains and makes the requester
  its first placement staff member, in one transaction. Nothing is created before that.
"""
import json
import re
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.institution import (
    OPEN_COLLEGE_REQUEST_STATUSES,
    CollegeRequest,
    FacultyMembership,
    Institution,
    InstitutionDomain,
)
from app.models.notification import Notification
from app.models.user import User
from app.services import institutions as links

MAX_DOMAINS = 5
WEBSITE_RE = re.compile(r"^https?://[^\s/$.?#][^\s]*$", re.IGNORECASE)


def _text(value: Optional[str], label: str, limit: int, required: bool = False) -> Optional[str]:
    cleaned = (value or "").strip()
    if required and not cleaned:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Enter the {label}.")
    if len(cleaned) > limit:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Keep the {label} under {limit} characters.")
    return cleaned or None


def domain_list(row: CollegeRequest) -> list[str]:
    try:
        return list(json.loads(row.domains or "[]"))
    except ValueError:
        return []


def clean_domains(values: list[str]) -> list[str]:
    domains: list[str] = []
    for value in values or []:
        domain = links.clean_domain(value)
        if domain not in domains:
            domains.append(domain)
    if not domains:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Add at least one official email domain.")
    if len(domains) > MAX_DOMAINS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Add at most {MAX_DOMAINS} domains.")
    return domains


async def _check_domains_free(db: AsyncSession, domains: list[str], skip_request_id=None) -> None:
    taken = (
        await db.execute(
            select(InstitutionDomain.domain, Institution.name)
            .join(Institution, Institution.id == InstitutionDomain.institution_id)
            .where(InstitutionDomain.domain.in_(domains))
        )
    ).first()
    if taken:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{taken[0]} already belongs to {taken[1]} on AspirePath. Ask for staff access on My college instead.",
        )
    open_rows = (
        await db.execute(select(CollegeRequest).where(CollegeRequest.status.in_(OPEN_COLLEGE_REQUEST_STATUSES)))
    ).scalars()
    for row in open_rows:
        if row.id != skip_request_id and set(domain_list(row)) & set(domains):
            raise HTTPException(status.HTTP_409_CONFLICT, "A request for this college is already waiting.")


async def latest_request(db: AsyncSession, user: User) -> Optional[CollegeRequest]:
    return (
        await db.execute(
            select(CollegeRequest).where(CollegeRequest.user_id == user.id)
            .order_by(CollegeRequest.created_at.desc()).limit(1)
        )
    ).scalar_one_or_none()


async def start_request(db: AsyncSession, user: User, data: dict) -> CollegeRequest:
    latest = await latest_request(db, user)
    if latest and latest.status in OPEN_COLLEGE_REQUEST_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a college request waiting.")

    domains = clean_domains(data.get("domains") or [])
    email = links.normalize_email(data.get("official_email") or "")
    if links.email_domain(email) not in domains:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Use an official email on one of the domains you listed."
        )
    website = _text(data.get("website"), "website", 255)
    if website and not WEBSITE_RE.match(website):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter the website like https://aurora.edu.in.")
    count = data.get("student_count")
    if count is not None and not 1 <= int(count) <= 500000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter the number of students as a whole number.")

    await links._check_login_email(db, user, email)
    await _check_domains_free(db, domains)

    row = CollegeRequest(
        user_id=user.id,
        college_name=_text(data.get("college_name"), "college name", 200, required=True),
        city=_text(data.get("city"), "city", 120, required=True),
        state=_text(data.get("state"), "state", 120),
        website=website,
        domains=json.dumps(domains),
        institutional_email=email,
        designation=_text(data.get("designation"), "designation", 120, required=True),
        phone=_text(data.get("phone"), "phone number", 30),
        student_count=int(count) if count is not None else None,
        grading_scale=_text(data.get("grading_scale"), "grading scale", 20),
        note=_text(data.get("note"), "note", 2000),
        status="pending_email",
        otp_attempts=0,
    )
    db.add(row)
    await db.flush()
    await links._send_code(db, row, user, purpose="college_request")
    return row


async def _own_request(db: AsyncSession, user: User, request_id) -> CollegeRequest:
    row = await db.get(CollegeRequest, request_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    return row


async def resend_code(db: AsyncSession, user: User, request_id) -> CollegeRequest:
    row = await _own_request(db, user, request_id)
    if row.status != "pending_email":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "There is no code waiting for this request.")
    await links._send_code(db, row, user, purpose="college_request")
    return row


async def verify_code(db: AsyncSession, user: User, request_id, code: str) -> CollegeRequest:
    row = await _own_request(db, user, request_id)
    if not links._check_code(row, code):
        await db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code is not right.")
    links._mark_email_verified(row)
    row.status = "pending_approval"
    await db.commit()
    return row


async def cancel_request(db: AsyncSession, user: User, request_id) -> CollegeRequest:
    row = await _own_request(db, user, request_id)
    if row.status not in OPEN_COLLEGE_REQUEST_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, "This request is already decided.")
    row.status = "cancelled"
    row.otp_hash = None
    row.decided_at = links.utcnow()
    await db.commit()
    return row


async def _free_slug(db: AsyncSession, name: str) -> str:
    base = links.slugify(name)
    slug, n = base, 2
    while (await db.execute(select(Institution.id).where(Institution.slug == slug))).first():
        slug = f"{base[:110]}-{n}"
        n += 1
    return slug


async def decide(
    db: AsyncSession, row: CollegeRequest, action: str, reason: Optional[str], admin: User,
    college_name: Optional[str] = None,
) -> CollegeRequest:
    if row.status != "pending_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This request is {row.status.replace('_', ' ')}.")
    reason = (reason or "").strip() or None
    if action not in ("approve", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    if action == "reject" and not reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the person will see.")
    # Claim the request in the database, so two admins deciding at once cannot both go ahead.
    claimed = await db.execute(
        update(CollegeRequest)
        .where(CollegeRequest.id == row.id, CollegeRequest.status == "pending_approval")
        .values(decided_by=admin.id)
        .execution_options(synchronize_session=False)
    )
    if claimed.rowcount != 1:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Another admin has already decided this request.")
    if action == "reject":
        row.status = "rejected"
        row.reason = reason
        row.decided_by = admin.id
        row.decided_at = links.utcnow()
        db.add(Notification(
            user_id=row.user_id, title=f"Your request to add {row.college_name} was not approved",
            message=reason, type="WARNING", link_url="/register-college",
        ))
        await db.commit()
        return row
    domains = domain_list(row)
    await _check_domains_free(db, domains, skip_request_id=row.id)
    name = _text(college_name, "college name", 200) or row.college_name
    institution = Institution(
        name=name, slug=await _free_slug(db, name), status="approved", auto_link_enabled=False,
        grading_scale=row.grading_scale,
    )
    db.add(institution)
    await db.flush()
    for domain in domains:
        # Shared: students and staff of this college both use these domains. Every link still needs approval.
        db.add(InstitutionDomain(institution_id=institution.id, domain=domain, kind="shared"))
    now = links.utcnow()
    staff = FacultyMembership(
        user_id=row.user_id, institution_id=institution.id, institutional_email=row.institutional_email,
        designation=row.designation, proof_note="Registered the college on AspirePath.",
        status="approved", email_verified_at=row.email_verified_at, decided_by=admin.id, decided_at=now,
        otp_attempts=0,
    )
    db.add(staff)
    await db.flush()
    links.log_event(db, staff, "approved", admin, reason, details={"via": "college request", "institution": name})
    row.status = "approved"
    row.reason = reason
    row.institution_id = institution.id
    row.decided_by = admin.id
    row.decided_at = now
    db.add(Notification(
        user_id=row.user_id, title=f"{name} is now on AspirePath",
        message="Your placement dashboard is ready. Share the college link page with your students.",
        type="SUCCESS", link_url="/placement",
    ))
    await db.commit()
    return row
