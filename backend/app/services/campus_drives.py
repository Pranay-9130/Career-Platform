"""Campus drives: faculty create drives with rules, the engine screens students, faculty shortlist (2.0, P3).

Scope rules:
- Faculty see and change only drives and students of their own approved colleges (admins see all).
  Anything outside scope is 404, never 403, so ids do not leak.
- Students see only published or closed drives of the college they are an approved member of.
- Lists always join the current approved membership, so a revoked student drops out at once.
"""
import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import desc, func, or_, select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.admin_tools import AdminAuditLog
from app.models.campus_drive import (
    OUTCOMES,
    CampusDrive,
    CampusNotice,
    EligibilityCriteria,
    EligibilityResult,
    PlacementApplication,
)
from app.models.institution import (
    OPEN_CHANGE_STATUSES,
    FacultyMembership,
    Institution,
    InstitutionDomain,
    MembershipRequest,
    StudentMembership,
)
from app.models.notification import Notification
from app.models.placement_profile import AcademicChangeRequest, PlacementProfile
from app.models.profile import Profile
from app.models.resume import Resume
from app.models.user import User, UserRole
from app.services.academic_names import branch_key, degree_key, standard_branch, standard_degree
from app.services.eligibility import (
    CRITERIA_FIELDS,
    ELIGIBLE,
    INELIGIBLE,
    NEEDS_REVIEW,
    _show,
    evaluate,
    missing_requirements,
    profile_values,
)
from app.services.placement_profile import (
    PROFILE_STATUS_LABELS,
    SCALE_MAX,
    _approved_institution_id,
    _in_scope,
    essential_progress,
    reviewer_scope,
)

JOB_TYPES = ("Full-time", "Internship", "Contract", "Part-time")
LISTS = ("all", ELIGIBLE, INELIGIBLE, NEEDS_REVIEW, "interested", "shortlisted")
LIST_LIMIT = 2000


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: Optional[datetime]) -> Optional[datetime]:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _bad(message: str):
    raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, message)


# ------------------------------------------------------------------ input cleaning

def _text(data: dict, field: str, limit: int, required: bool = False) -> Optional[str]:
    value = data.get(field)
    value = str(value).strip() if value is not None else ""
    if required and not value:
        _bad(f"{field.replace('_', ' ').capitalize()} is required.")
    if len(value) > limit:
        _bad(f"{field.replace('_', ' ').capitalize()} is too long.")
    return value or None


def _url(data: dict, field: str) -> Optional[str]:
    val = _text(data, field, 500)
    if val and not val.startswith(("http://", "https://")):
        _bad(f"{field.replace('_', ' ').capitalize()} must start with http:// or https://.")
    return val


def _dt(value, label: str) -> Optional[datetime]:
    if not value:
        return None
    try:
        return _aware(datetime.fromisoformat(str(value).replace("Z", "+00:00")))
    except ValueError:
        _bad(f"{label} is not a valid date.")


def clean_details(data: dict) -> dict:
    job_type = data.get("job_type") or "Full-time"
    if job_type not in JOB_TYPES:
        _bad("Choose a job type.")
    deadline = _dt(data.get("deadline"), "Deadline")
    reg_open = _dt(data.get("registration_open_at"), "Registration open date")
    withdraw_dl = _dt(data.get("withdrawal_deadline"), "Withdrawal deadline")
    if reg_open and deadline and reg_open > deadline:
        _bad("Registration open date must be before the registration deadline.")
    if withdraw_dl and deadline and withdraw_dl > deadline:
        _bad("Withdrawal deadline must be on or before the registration deadline.")
    reg_method = data.get("registration_method") or "aspirepath"
    if reg_method not in ("aspirepath", "external", "both"):
        _bad("Choose a valid registration method.")
    ext_url = _url(data, "external_registration_url")
    if reg_method in ("external", "both") and not ext_url:
        _bad("External registration URL is required for external registration.")
    return {
        "title": _text(data, "title", 200, required=True),
        "company_name": _text(data, "company_name", 200, required=True),
        "job_type": job_type,
        "location": _text(data, "location", 150),
        "compensation": _text(data, "compensation", 100),
        "description": _text(data, "description", 5000) or "",
        "deadline": deadline,
        "company_logo_url": _url(data, "company_logo_url"),
        "company_website": _url(data, "company_website"),
        "recruiter_contact": _text(data, "recruiter_contact", 300),
        "employment_type": _text(data, "employment_type", 40),
        "drive_type": _text(data, "drive_type", 40),
        "work_mode": _text(data, "work_mode", 40),
        "vacancies": _whole(data.get("vacancies"), "Vacancies", 1, 10000),
        "service_agreement": _text(data, "service_agreement", 300),
        "responsibilities": _text(data, "responsibilities", 5000),
        "mandatory_skills": _list(data.get("mandatory_skills"), "Mandatory skills"),
        "preferred_skills": _list(data.get("preferred_skills"), "Preferred skills"),
        "notice_pdf_url": _url(data, "notice_pdf_url"),
        "registration_open_at": reg_open,
        "withdrawal_deadline": withdraw_dl,
        "registration_cap": _whole(data.get("registration_cap"), "Registration cap", 1, 50000),
        "rounds": data.get("rounds") if isinstance(data.get("rounds"), list) else None,
        "registration_method": reg_method,
        "external_registration_url": ext_url,
        "custom_questions": data.get("custom_questions") if isinstance(data.get("custom_questions"), list) else None,
        "required_documents": _list(data.get("required_documents"), "Required documents"),
        "consent_text": _text(data, "consent_text", 1000),
    }


def _list(value, label: str, standard=None, key=None) -> Optional[list]:
    """Up to 30 values without repeats. `standard` gives the stored label ("b TECH" -> "B.Tech") and `key`
    decides what counts as a repeat ("CSE" and "Computer Science")."""
    if value in (None, "", []):
        return None
    if not isinstance(value, list) or len(value) > 30:
        _bad(f"{label}: give up to 30 values.")
    standard = standard or (lambda text: text)
    key = key or (lambda text: text.lower())
    out, seen = [], set()
    for item in value:
        text = str(item).strip()
        if not text or len(text) > 120:
            _bad(f"{label}: each value must be 1 to 120 characters.")
        if key(text) not in seen:
            seen.add(key(text))
            out.append(standard(text))
    return out or None


def _whole(value, label: str, low: int, high: int) -> Optional[int]:
    if value in (None, ""):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        _bad(f"{label} must be a whole number.")
    if not number.is_integer() or not low <= number <= high:
        _bad(f"{label} must be a whole number from {low} to {high}.")
    return int(number)


def _minimum(data: dict, field: str, scale_field: str, label: str, scales) -> tuple:
    value = data.get(field)
    if value in (None, ""):
        return None, None
    scale = data.get(scale_field) or scales[0]
    if scale not in scales:
        _bad(f"{label}: choose a valid scale.")
    try:
        number = float(value)
    except (TypeError, ValueError):
        _bad(f"{label} must be a number.")
    if not 0 <= number <= SCALE_MAX[scale]:
        _bad(f"{label} must be between 0 and {SCALE_MAX[scale]:g} on this scale.")
    return number, scale


def clean_criteria(data: Optional[dict]) -> dict:
    data = data or {}
    out: dict[str, Any] = {
        "degrees": _list(data.get("degrees"), "Degrees", standard_degree, degree_key),
        "branches": _list(data.get("branches"), "Branches", standard_branch, branch_key),
    }
    batches = data.get("batches")
    if batches in (None, "", []):
        out["batches"] = None
    else:
        if not isinstance(batches, list) or len(batches) > 10:
            _bad("Batches: give up to 10 years.")
        out["batches"] = sorted({_whole(b, "Batch", 2000, 2040) for b in batches if b not in (None, "")}) or None
    percent_first = ("percent", "10", "5", "4")
    out["min_cgpa"], out["cgpa_scale"] = _minimum(data, "min_cgpa", "cgpa_scale", "Minimum CGPA", ("10", "5", "4", "percent"))
    out["min_tenth"], out["tenth_scale"] = _minimum(data, "min_tenth", "tenth_scale", "Minimum 10th", percent_first)
    out["min_twelfth"], out["twelfth_scale"] = _minimum(
        data, "min_twelfth", "twelfth_scale", "Minimum 12th", percent_first
    )
    out["min_diploma"], out["diploma_scale"] = _minimum(
        data, "min_diploma", "diploma_scale", "Minimum diploma", percent_first
    )
    out["max_active_backlogs"] = _whole(data.get("max_active_backlogs"), "Active backlogs allowed", 0, 60)
    out["max_historical_backlogs"] = _whole(data.get("max_historical_backlogs"), "Backlogs ever allowed", 0, 60)
    out["max_gap_months"] = _whole(data.get("max_gap_months"), "Education gap allowed", 0, 240)
    out["mandatory_skills"] = _list(data.get("mandatory_skills"), "Mandatory skills")
    out["preferred_skills"] = _list(data.get("preferred_skills"), "Preferred skills")
    out["placed_student_policy"] = _text(data, "placed_student_policy", 40)
    out["additional_rules"] = _text(data, "additional_rules", 2000)
    enabled = data.get("enabled_criteria")
    out["enabled_criteria"] = [str(k) for k in enabled] if isinstance(enabled, list) else None
    return out


def criteria_dict(row: Optional[EligibilityCriteria]) -> dict:
    fields = (*CRITERIA_FIELDS, "mandatory_skills", "preferred_skills", "placed_student_policy", "additional_rules", "enabled_criteria")
    return {field: (getattr(row, field) if row else None) for field in fields}


def criteria_summary(criteria: dict) -> list[str]:
    """Plain lines a student or faculty member can read."""
    lines = []
    if criteria.get("batches"):
        lines.append("Batch " + " or ".join(str(b) for b in criteria["batches"]))
    if criteria.get("degrees"):
        lines.append("Degree " + " or ".join(criteria["degrees"]))
    if criteria.get("branches"):
        lines.append("Branch " + " or ".join(criteria["branches"]))
    for field, scale, label in (
        ("min_cgpa", "cgpa_scale", "CGPA"), ("min_tenth", "tenth_scale", "10th"),
        ("min_twelfth", "twelfth_scale", "12th"), ("min_diploma", "diploma_scale", "Diploma"),
    ):
        if criteria.get(field) is not None:
            lines.append(f"{label} {_show(criteria[field], criteria.get(scale) or ('10' if field == 'min_cgpa' else 'percent'))} or more")
    if criteria.get("max_active_backlogs") is not None:
        lines.append(f"At most {criteria['max_active_backlogs']} active backlogs")
    if criteria.get("max_historical_backlogs") is not None:
        lines.append(f"At most {criteria['max_historical_backlogs']} backlogs ever")
    if criteria.get("max_gap_months") is not None:
        lines.append(f"Education gap up to {criteria['max_gap_months']} months")
    return lines


# ------------------------------------------------------------------ lookups

async def _current_criteria(db: AsyncSession, drive: CampusDrive) -> dict:
    row = (
        await db.execute(
            select(EligibilityCriteria).where(
                EligibilityCriteria.drive_id == drive.id, EligibilityCriteria.version == drive.criteria_version
            )
        )
    ).scalar_one_or_none()
    return criteria_dict(row)


async def _drive_in_scope(db: AsyncSession, user: User, drive_id) -> CampusDrive:
    scope = await reviewer_scope(db, user)
    drive = await db.get(CampusDrive, drive_id)
    if not drive or not _in_scope(scope, drive.institution_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drive not found.")
    return drive


async def _pick_institution(db: AsyncSession, user: User, institution_id) -> Any:
    scope = await reviewer_scope(db, user)
    if institution_id is None:
        if scope is None:
            _bad("Choose a college.")
        return scope[0]
    if not _in_scope(scope, institution_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
    college = await db.get(Institution, institution_id)
    if not college or college.status != "approved":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
    return institution_id


async def members(db: AsyncSession, institution_id) -> list[tuple]:
    """(user, membership, placement profile or None) for every approved student of one approved college."""
    rows = await db.execute(
        select(User, StudentMembership, PlacementProfile)
        .join(StudentMembership, StudentMembership.user_id == User.id)
        .join(Institution, Institution.id == StudentMembership.institution_id)
        .outerjoin(PlacementProfile, PlacementProfile.user_id == User.id)
        .where(
            StudentMembership.institution_id == institution_id,
            StudentMembership.status == "approved",
            Institution.status == "approved",
            User.is_active.is_(True),
        )
        .order_by(User.full_name)
    )
    return list(rows.all())


# ------------------------------------------------------------------ notices (in-app only; email waits for the founder's answer)

async def notify_once(
    db: AsyncSession, user_id, key: str, title: str, message: str, kind: str = "INFO", link: str = "/campus-placements",
    sent_keys: Optional[set] = None,
) -> bool:
    """Add a notification unless this key was already sent. Keys look like event:drive:student.
    `sent_keys` is a set prefetched by a bulk caller; it is read and updated instead of querying per student."""
    if sent_keys is not None:
        if key[:200] in sent_keys:
            return False
    else:
        seen = (await db.execute(select(CampusNotice.id).where(CampusNotice.key == key))).scalar_one_or_none()
        if seen is not None:
            return False
    if sent_keys is not None:
        sent_keys.add(key[:200])
    db.add(CampusNotice(user_id=user_id, key=key[:200]))
    db.add(Notification(user_id=user_id, title=title, message=message, type=kind, link_url=link))
    await db.flush()
    return True


async def _notice_for(db: AsyncSession, drive: CampusDrive, user_id, outcome: dict, app, sent_keys=None) -> None:
    if drive.status != "published":
        return
    if outcome["result"] == ELIGIBLE:
        await notify_once(
            db, user_id, f"eligible:{drive.id}:{user_id}",
            f"You are eligible for {drive.title} at {drive.company_name}",
            "Open Campus placements to show interest before the deadline.", "SUCCESS", sent_keys=sent_keys,
        )
    elif app is not None and app.status in ("interested", "shortlisted"):
        await notify_once(
            db, user_id, f"no_longer_eligible:{drive.id}:{user_id}:{drive.criteria_version}",
            f"Check your details for {drive.title}",
            "You showed interest, but you no longer match the rules: " + "; ".join(outcome["reasons"])[:500],
            "WARNING", sent_keys=sent_keys,
        )


# ------------------------------------------------------------------ screening

async def _store_result(db: AsyncSession, drive: CampusDrive, user_id, outcome: dict, now: datetime, existing=None) -> None:
    """`existing` is a {user_id: row} map prefetched by a bulk caller; without it, one query per student."""
    if existing is not None:
        row = existing.get(user_id)
    else:
        row = (
            await db.execute(
                select(EligibilityResult).where(
                    EligibilityResult.drive_id == drive.id,
                    EligibilityResult.user_id == user_id,
                    EligibilityResult.criteria_version == drive.criteria_version,
                )
            )
        ).scalar_one_or_none()
    if row is None:
        row = EligibilityResult(drive_id=drive.id, user_id=user_id, criteria_version=drive.criteria_version)
        db.add(row)
        if existing is not None:
            existing[user_id] = row
    row.result = outcome["result"]
    row.reasons = outcome["reasons"]
    row.evaluated_at = now


def _flag(application: Optional[PlacementApplication], outcome: dict) -> None:
    """A changed result after interest goes to faculty instead of silently dropping the student."""
    if application is None or application.status not in ("interested", "shortlisted"):
        return
    if outcome["result"] == ELIGIBLE:
        application.needs_review = False
        application.review_note = None
    else:
        application.needs_review = True
        application.review_note = "; ".join(outcome["reasons"])[:1000]


async def screen(db: AsyncSession, drive: CampusDrive) -> dict:
    criteria = await _current_criteria(db, drive)
    now = utcnow()
    apps = {
        a.user_id: a
        for a in (
            await db.execute(select(PlacementApplication).where(PlacementApplication.drive_id == drive.id))
        ).scalars()
    }
    counts = {ELIGIBLE: 0, INELIGIBLE: 0, NEEDS_REVIEW: 0}
    # Prefetch once per drive instead of two or three queries per student (keeps database transfer low).
    results = {
        r.user_id: r
        for r in (
            await db.execute(
                select(EligibilityResult).where(
                    EligibilityResult.drive_id == drive.id,
                    EligibilityResult.criteria_version == drive.criteria_version,
                )
            )
        ).scalars()
    }
    sent_keys = {
        key for (key,) in (
            await db.execute(
                select(CampusNotice.key).where(
                    or_(
                        CampusNotice.key.startswith(f"eligible:{drive.id}:"),
                        CampusNotice.key.startswith(f"no_longer_eligible:{drive.id}:"),
                    )
                )
            )
        ).all()
    }
    for user, _membership, profile in await members(db, drive.institution_id):
        outcome = evaluate(criteria, profile_values(profile))
        counts[outcome["result"]] += 1
        await _store_result(db, drive, user.id, outcome, now, existing=results)
        _flag(apps.get(user.id), outcome)
        await _notice_for(db, drive, user.id, outcome, apps.get(user.id), sent_keys=sent_keys)
    drive.last_screened_at = now
    return counts


async def rescreen_student(db: AsyncSession, user_id) -> int:
    """Recheck one student on every open drive of their college. Called when their profile, verification
    or college link changes. The caller commits."""
    institution_id = await _approved_institution_id(db, user_id)
    if institution_id is None:
        return 0
    profile = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user_id))
    ).scalar_one_or_none()
    values = profile_values(profile)
    drives = (
        await db.execute(
            select(CampusDrive).where(
                CampusDrive.institution_id == institution_id, CampusDrive.status == "published"
            )
        )
    ).scalars().all()
    now = utcnow()
    for drive in drives:
        outcome = evaluate(await _current_criteria(db, drive), values)
        app = (
            await db.execute(
                select(PlacementApplication).where(
                    PlacementApplication.drive_id == drive.id, PlacementApplication.user_id == user_id
                )
            )
        ).scalar_one_or_none()
        await _store_result(db, drive, user_id, outcome, now)
        _flag(app, outcome)
        await _notice_for(db, drive, user_id, outcome, app)
    return len(drives)


async def preview(db: AsyncSession, user: User, institution_id, criteria: dict) -> dict:
    institution_id = await _pick_institution(db, user, institution_id)
    rules = clean_criteria(criteria)
    counts = {ELIGIBLE: 0, INELIGIBLE: 0, NEEDS_REVIEW: 0}
    for _user, _membership, profile in await members(db, institution_id):
        counts[evaluate(rules, profile_values(profile))["result"]] += 1
    return {"counts": counts, "total": sum(counts.values()), "summary": criteria_summary(rules)}


# ------------------------------------------------------------------ faculty: drives

async def _save_criteria(db: AsyncSession, drive: CampusDrive, user: User, rules: dict, version: int) -> None:
    db.add(EligibilityCriteria(drive_id=drive.id, version=version, created_by=user.id, **rules))
    drive.criteria_version = version


async def create_drive(db: AsyncSession, user: User, data: dict) -> CampusDrive:
    institution_id = await _pick_institution(db, user, data.get("institution_id"))
    details = clean_details(data)
    rules = clean_criteria(data.get("criteria"))
    drive = CampusDrive(institution_id=institution_id, created_by=user.id, status="draft", **details)
    db.add(drive)
    await db.flush()
    await _save_criteria(db, drive, user, rules, 1)
    await db.commit()
    return drive


async def update_drive(db: AsyncSession, user: User, drive_id, data: dict) -> CampusDrive:
    drive = await _drive_in_scope(db, user, drive_id)
    if drive.status in ("closed", "cancelled"):
        raise HTTPException(status.HTTP_409_CONFLICT, "A closed or cancelled drive cannot be edited.")
    old_deadline = _aware(drive.deadline)
    old_rounds = drive.rounds
    merged = {
        "title": data.get("title", drive.title),
        "company_name": data.get("company_name", drive.company_name),
        "job_type": data.get("job_type", drive.job_type),
        "location": data.get("location", drive.location),
        "compensation": data.get("compensation", drive.compensation),
        "description": data.get("description", drive.description),
        "deadline": data.get("deadline", drive.deadline.isoformat() if drive.deadline else None),
        "company_logo_url": data.get("company_logo_url", drive.company_logo_url),
        "company_website": data.get("company_website", drive.company_website),
        "recruiter_contact": data.get("recruiter_contact", drive.recruiter_contact),
        "employment_type": data.get("employment_type", drive.employment_type),
        "drive_type": data.get("drive_type", drive.drive_type),
        "work_mode": data.get("work_mode", drive.work_mode),
        "vacancies": data.get("vacancies", drive.vacancies),
        "service_agreement": data.get("service_agreement", drive.service_agreement),
        "responsibilities": data.get("responsibilities", drive.responsibilities),
        "mandatory_skills": data.get("mandatory_skills", drive.mandatory_skills),
        "preferred_skills": data.get("preferred_skills", drive.preferred_skills),
        "notice_pdf_url": data.get("notice_pdf_url", drive.notice_pdf_url),
        "registration_open_at": data.get("registration_open_at", drive.registration_open_at.isoformat() if drive.registration_open_at else None),
        "withdrawal_deadline": data.get("withdrawal_deadline", drive.withdrawal_deadline.isoformat() if drive.withdrawal_deadline else None),
        "registration_cap": data.get("registration_cap", drive.registration_cap),
        "rounds": data.get("rounds", drive.rounds),
        "registration_method": data.get("registration_method", drive.registration_method),
        "external_registration_url": data.get("external_registration_url", drive.external_registration_url),
        "custom_questions": data.get("custom_questions", drive.custom_questions),
        "required_documents": data.get("required_documents", drive.required_documents),
        "consent_text": data.get("consent_text", drive.consent_text),
    }
    cleaned = clean_details(merged)
    for key, value in cleaned.items():
        setattr(drive, key, value)
    criteria_changed = False
    if "criteria" in data:
        rules = clean_criteria(data.get("criteria"))
        if rules != await _current_criteria(db, drive):
            criteria_changed = True
            await _save_criteria(db, drive, user, rules, drive.criteria_version + 1)
            await db.flush()
    material = drive.status == "published" and (
        criteria_changed or _aware(drive.deadline) != old_deadline or drive.rounds != old_rounds
    )
    if material:
        await screen(db, drive)
        apps = (await db.execute(select(PlacementApplication).where(
            PlacementApplication.drive_id == drive.id,
            PlacementApplication.status.in_(("interested", "shortlisted")),
        ))).scalars()
        stamp = utcnow().strftime("%Y%m%d%H%M%S")
        for app in apps:
            await notify_once(
                db, app.user_id, f"drive_update:{drive.id}:{app.user_id}:{stamp}",
                f"Update on {drive.title} at {drive.company_name}",
                "The deadline, eligibility criteria, or schedule was updated. Check your drive status.",
                "INFO", "/campus-placements",
            )
    await db.commit()
    drive._material_warning = "Published drive updated: affected applicants were re-evaluated and notified." if material else None
    return drive


async def change_status(db: AsyncSession, user: User, drive_id, action: str, reason: Optional[str] = None) -> CampusDrive:
    drive = await _drive_in_scope(db, user, drive_id)
    allowed = {"publish": ("draft",), "close": ("published",), "cancel": ("draft", "published")}
    if action not in allowed:
        _bad("Unknown action.")
    if drive.status not in allowed[action]:
        raise HTTPException(status.HTTP_409_CONFLICT, f"A {drive.status} drive cannot be {action}ed this way.")
    clean_reason = (reason or "").strip() or None
    if action == "cancel" and not clean_reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason before cancelling a drive.")
    now = utcnow()
    if action == "publish":
        drive.status = "published"
        drive.published_at = now
        await screen(db, drive)
    elif action == "close":
        drive.status = "closed"
        drive.closed_at = now
    else:
        drive.status = "cancelled"
        drive.cancel_reason = clean_reason
        drive.closed_at = now
    await db.commit()
    return drive


async def copy_drive(db: AsyncSession, user: User, drive_id) -> CampusDrive:
    """A new draft with the same details and rules, for a company that visits every year. No deadline."""
    source = await _drive_in_scope(db, user, drive_id)
    drive = CampusDrive(
        institution_id=source.institution_id, created_by=user.id, status="draft",
        title=f"{source.title} (copy)"[:200], company_name=source.company_name, job_type=source.job_type,
        location=source.location, compensation=source.compensation, description=source.description,
        company_logo_url=source.company_logo_url, company_website=source.company_website,
        recruiter_contact=source.recruiter_contact, employment_type=source.employment_type,
        drive_type=source.drive_type, work_mode=source.work_mode, vacancies=source.vacancies,
        service_agreement=source.service_agreement, responsibilities=source.responsibilities,
        mandatory_skills=source.mandatory_skills, preferred_skills=source.preferred_skills,
        rounds=source.rounds, registration_method=source.registration_method,
        external_registration_url=source.external_registration_url, custom_questions=source.custom_questions,
        required_documents=source.required_documents, consent_text=source.consent_text,
        deadline=None,
    )
    db.add(drive)
    await db.flush()
    await _save_criteria(db, drive, user, await _current_criteria(db, source), 1)
    await db.commit()
    return drive


async def rescreen(db: AsyncSession, user: User, drive_id) -> dict:
    drive = await _drive_in_scope(db, user, drive_id)
    if drive.status != "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only a published drive is screened.")
    counts = await screen(db, drive)
    await db.commit()
    return counts


async def _counts(db: AsyncSession, drive: CampusDrive) -> dict:
    """Result and application counts, limited to students who are still approved members."""
    current = {u.id for u, _m, _p in await members(db, drive.institution_id)}
    results = (
        await db.execute(
            select(EligibilityResult.user_id, EligibilityResult.result).where(
                EligibilityResult.drive_id == drive.id,
                EligibilityResult.criteria_version == drive.criteria_version,
            )
        )
    ).all()
    counts = {ELIGIBLE: 0, INELIGIBLE: 0, NEEDS_REVIEW: 0, "interested": 0, "shortlisted": 0, "flagged": 0}
    for user_id, result in results:
        if user_id in current:
            counts[result] += 1
    for app in (await db.execute(select(PlacementApplication).where(PlacementApplication.drive_id == drive.id))).scalars():
        if app.user_id not in current:
            continue
        if app.status in ("interested", "shortlisted"):
            counts["interested"] += 1
        if app.status == "shortlisted":
            counts["shortlisted"] += 1
        if app.needs_review and app.status in ("interested", "shortlisted"):
            counts["flagged"] += 1
    counts["students"] = len(current)
    return counts


async def drive_read(db: AsyncSession, drive: CampusDrive, with_counts: bool = True) -> dict:
    criteria = await _current_criteria(db, drive)
    college = await db.get(Institution, drive.institution_id)
    out = {
        "id": drive.id, "institution_id": drive.institution_id, "college": college.name if college else None,
        "title": drive.title, "company_name": drive.company_name, "job_type": drive.job_type,
        "location": drive.location, "compensation": drive.compensation, "description": drive.description,
        "deadline": _aware(drive.deadline), "status": drive.status, "criteria_version": drive.criteria_version,
        "criteria": criteria, "summary": criteria_summary(criteria), "published_at": drive.published_at,
        "closed_at": drive.closed_at, "last_screened_at": drive.last_screened_at, "created_at": drive.created_at,
        "company_logo_url": drive.company_logo_url, "company_website": drive.company_website,
        "recruiter_contact": drive.recruiter_contact, "employment_type": drive.employment_type,
        "drive_type": drive.drive_type, "work_mode": drive.work_mode, "vacancies": drive.vacancies,
        "service_agreement": drive.service_agreement, "responsibilities": drive.responsibilities,
        "mandatory_skills": drive.mandatory_skills or [], "preferred_skills": drive.preferred_skills or [],
        "notice_pdf_url": drive.notice_pdf_url, "registration_open_at": _aware(drive.registration_open_at),
        "withdrawal_deadline": _aware(drive.withdrawal_deadline), "registration_cap": drive.registration_cap,
        "rounds": drive.rounds or [], "registration_method": drive.registration_method or "aspirepath",
        "external_registration_url": drive.external_registration_url, "custom_questions": drive.custom_questions or [],
        "required_documents": drive.required_documents or [], "consent_text": drive.consent_text,
        "cancel_reason": drive.cancel_reason,
    }
    if getattr(drive, "_material_warning", None):
        out["material_change_warning"] = drive._material_warning
    if with_counts:
        out["counts"] = await _counts(db, drive)
    return out


async def list_drives(db: AsyncSession, user: User, status_filter: Optional[str]) -> list[dict]:
    scope = await reviewer_scope(db, user)
    stmt = select(CampusDrive).order_by(desc(CampusDrive.created_at)).limit(200)
    if scope is not None:
        stmt = stmt.where(CampusDrive.institution_id.in_(scope))
    if status_filter:
        stmt = stmt.where(CampusDrive.status == status_filter)
    return [await drive_read(db, d) for d in (await db.execute(stmt)).scalars()]


async def get_drive(db: AsyncSession, user: User, drive_id) -> dict:
    return await drive_read(db, await _drive_in_scope(db, user, drive_id))


def _student_row(user: User, membership: StudentMembership, profile: Optional[PlacementProfile]) -> dict:
    return {
        "user_id": user.id, "name": user.full_name, "email": user.email, "roll_number": membership.roll_number,
        "degree": profile.degree if profile else None, "branch": profile.branch if profile else None,
        "batch": profile.graduation_year if profile else None,
        "cgpa": profile.cgpa if profile else None, "cgpa_scale": profile.cgpa_scale if profile else None,
    }


async def drive_students(db: AsyncSession, user: User, drive_id, list_name: str, search: Optional[str]) -> dict:
    if list_name not in LISTS:
        _bad("Unknown list.")
    drive = await _drive_in_scope(db, user, drive_id)
    results = {
        r.user_id: r
        for r in (
            await db.execute(
                select(EligibilityResult).where(
                    EligibilityResult.drive_id == drive.id,
                    EligibilityResult.criteria_version == drive.criteria_version,
                )
            )
        ).scalars()
    }
    apps = {
        a.user_id: a
        for a in (
            await db.execute(select(PlacementApplication).where(PlacementApplication.drive_id == drive.id))
        ).scalars()
    }
    needle = (search or "").strip().lower()
    rows = []
    for member, membership, profile in await members(db, drive.institution_id):
        result, app = results.get(member.id), apps.get(member.id)
        effective = (result.override_result or result.result) if result else None
        if list_name in (ELIGIBLE, INELIGIBLE, NEEDS_REVIEW) and effective != list_name:
            continue
        if list_name == "interested" and (not app or app.status not in ("interested", "shortlisted")):
            continue
        if list_name == "shortlisted" and (not app or app.status != "shortlisted"):
            continue
        if needle and needle not in member.full_name.lower() and needle not in membership.roll_number.lower():
            continue
        row = _student_row(member, membership, profile)
        row.update(
            result=effective,
            original_result=result.result if result else None,
            override_result=result.override_result if result else None,
            override_reason=result.override_reason if result else None,
            reasons=result.reasons if result else [],
            evaluated_at=result.evaluated_at if result else None,
            application=app.status if app else None, outcome=app.outcome if app else None,
            round_results=app.round_results if app else None,
            flagged=bool(app and app.needs_review and app.status in ("interested", "shortlisted")),
            review_note=app.review_note if app else None,
        )
        rows.append(row)
        if len(rows) >= LIST_LIMIT:
            break
    return {"drive": await drive_read(db, drive), "list": list_name, "students": rows}


async def shortlist(db: AsyncSession, user: User, drive_id, user_ids: list) -> dict:
    """Recheck each student now; only students who are still eligible and interested are shortlisted."""
    drive = await _drive_in_scope(db, user, drive_id)
    if drive.status not in ("published", "closed"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Publish the drive first.")
    criteria = await _current_criteria(db, drive)
    current = {u.id: (u, p) for u, _m, p in await members(db, drive.institution_id)}
    wanted = set(user_ids)
    apps = (
        await db.execute(
            select(PlacementApplication).where(
                PlacementApplication.drive_id == drive.id, PlacementApplication.user_id.in_(wanted)
            )
        )
    ).scalars()
    now, done, skipped = utcnow(), 0, []
    found = set()
    for app in apps:
        found.add(app.user_id)
        member = current.get(app.user_id)
        if member is None:
            skipped.append({"user_id": app.user_id, "name": None, "reasons": ["No longer a linked student"]})
            continue
        if app.status != "interested":
            skipped.append({"user_id": app.user_id, "name": member[0].full_name,
                            "reasons": [f"Status is {app.status.replace('_', ' ')}"]})
            continue
        if member[1] is None or member[1].completed_at is None:
            skipped.append({
                "user_id": app.user_id,
                "name": member[0].full_name,
                "reasons": ["Advanced Placement Profile (all 8 sections) must be completed before shortlisting."],
            })
            continue
        outcome = evaluate(criteria, profile_values(member[1]))
        await _store_result(db, drive, app.user_id, outcome, now)
        _flag(app, outcome)
        if outcome["result"] != ELIGIBLE:
            skipped.append({"user_id": app.user_id, "name": member[0].full_name, "reasons": outcome["reasons"]})
            continue
        app.status = "shortlisted"
        app.decided_by = user.id
        app.decided_at = now
        done += 1
        await notify_once(
            db, app.user_id, f"shortlisted:{drive.id}:{app.user_id}",
            f"You are shortlisted for {drive.title} at {drive.company_name}",
            "Your placement team will share the next steps.", "SUCCESS",
        )
    for missing in wanted - found:
        skipped.append({"user_id": missing, "name": None, "reasons": ["Has not shown interest"]})
    await db.commit()
    return {"shortlisted": done, "skipped": skipped}


async def set_outcome(db: AsyncSession, user: User, drive_id, student_id, outcome: Optional[str]) -> dict:
    drive = await _drive_in_scope(db, user, drive_id)
    if outcome is not None and outcome not in OUTCOMES:
        _bad("Unknown outcome.")
    app = (
        await db.execute(
            select(PlacementApplication).where(
                PlacementApplication.drive_id == drive.id, PlacementApplication.user_id == student_id
            )
        )
    ).scalar_one_or_none()
    if not app or app.status != "shortlisted":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only shortlisted students get an outcome.")
    app.outcome = outcome
    app.outcome_at = utcnow() if outcome else None
    if outcome:
        words = {"selected": "You are selected", "not_selected": "Result shared", "offer_declined": "Offer declined",
                 "absent": "Marked absent"}
        await notify_once(
            db, student_id, f"outcome:{outcome}:{drive.id}:{student_id}",
            f"{words[outcome]}: {drive.title} at {drive.company_name}",
            "See Campus placements for details.", "SUCCESS" if outcome == "selected" else "INFO",
        )
    await db.commit()
    return {"user_id": student_id, "outcome": app.outcome}


EXPORT_COLUMNS = (
    ("Name", "name"), ("Roll number", "roll_number"), ("Email", "email"), ("Degree", "degree"),
    ("Branch", "branch"), ("Batch", "batch"), ("CGPA", "cgpa"), ("CGPA scale", "cgpa_scale"),
    ("Result", "result"), ("Reasons", "reasons"), ("Interest", "application"), ("Outcome", "outcome"),
)


def export_cell(key: str, value) -> str:
    if isinstance(value, list):
        value = "; ".join(value)
    text = "" if value is None else str(value).replace("_", " ")
    # Stop spreadsheet apps from running a cell as a formula (same rule as the admin exports).
    if text[:1] in ("=", "+", "-", "@", "\t", "\r") and key != "cgpa":
        text = "'" + text
    return text


async def export_csv(
    db: AsyncSession, user: User, drive_id, list_name: str, ip: Optional[str], only: Optional[list] = None
) -> tuple[str, str]:
    data = await drive_students(db, user, drive_id, list_name, None)
    if only:
        wanted = set(only)
        data["students"] = [row for row in data["students"] if row["user_id"] in wanted]
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([title for title, _ in EXPORT_COLUMNS])
    for row in data["students"]:
        writer.writerow([export_cell(key, row.get(key)) for _title, key in EXPORT_COLUMNS])
    # Only the count goes in the log, never student details.
    db.add(AdminAuditLog(
        admin_id=user.id, admin_email=user.email, action="Exported a campus drive list",
        target_id=str(drive_id), details={"list": list_name, "rows": len(data["students"]), "selected": bool(only)},
        ip_address=(ip or "")[:64] or None,
    ))
    await db.commit()
    slug = "".join(c if c.isalnum() else "-" for c in data["drive"]["company_name"].lower()).strip("-") or "drive"
    return "﻿" + buffer.getvalue(), f"{slug}-{list_name}.csv"


# ------------------------------------------------------------------ faculty: overview and directory

async def overview(db: AsyncSession, user: User) -> dict:
    scope = await reviewer_scope(db, user)
    colleges_stmt = select(Institution).where(Institution.status == "approved").order_by(Institution.name)
    if scope is not None:
        colleges_stmt = colleges_stmt.where(Institution.id.in_(scope))
    colleges = list((await db.execute(colleges_stmt)).scalars())
    linked = finished = essential_done = 0
    for college in colleges:
        for member, _m, profile in await members(db, college.id):
            linked += 1
            if profile is not None and profile.completed_at is not None:
                finished += 1
            if essential_progress(member, profile)["complete"]:
                essential_done += 1
    ids = [c.id for c in colleges]
    pending = (
        await db.execute(
            select(func.count()).select_from(AcademicChangeRequest).where(
                AcademicChangeRequest.status == "pending", AcademicChangeRequest.institution_id.in_(ids)
            )
        )
    ).scalar_one() if ids else 0
    drives = {}
    if ids:
        for state, count in (
            await db.execute(
                select(CampusDrive.status, func.count()).where(CampusDrive.institution_id.in_(ids))
                .group_by(CampusDrive.status)
            )
        ).all():
            drives[state] = count
    upcoming, flagged, waiting_links = [], 0, 0
    if ids:
        now = utcnow()
        soon = (
            await db.execute(
                select(CampusDrive).where(
                    CampusDrive.institution_id.in_(ids), CampusDrive.status == "published",
                    CampusDrive.deadline.is_not(None),
                ).order_by(CampusDrive.deadline)
            )
        ).scalars()
        for drive in soon:
            deadline = _aware(drive.deadline)
            if deadline and now <= deadline <= now + timedelta(days=14):
                upcoming.append({"id": drive.id, "title": drive.title, "company_name": drive.company_name,
                                 "deadline": deadline})
        flagged = (
            await db.execute(
                select(func.count()).select_from(PlacementApplication)
                .join(CampusDrive, CampusDrive.id == PlacementApplication.drive_id)
                .where(
                    CampusDrive.institution_id.in_(ids), PlacementApplication.needs_review.is_(True),
                    PlacementApplication.status.in_(("interested", "shortlisted")),
                )
            )
        ).scalar_one()
        waiting_links = (
            await db.execute(
                select(func.count()).select_from(StudentMembership).where(
                    StudentMembership.institution_id.in_(ids), StudentMembership.status == "pending_approval"
                )
            )
        ).scalar_one()
        active_registrations = (
            await db.execute(
                select(func.count()).select_from(PlacementApplication)
                .join(CampusDrive, CampusDrive.id == PlacementApplication.drive_id)
                .where(CampusDrive.institution_id.in_(ids), PlacementApplication.status.in_(("interested", "shortlisted")))
            )
        ).scalar_one()
        final_selections = (
            await db.execute(
                select(func.count()).select_from(PlacementApplication)
                .join(CampusDrive, CampusDrive.id == PlacementApplication.drive_id)
                .where(CampusDrive.institution_id.in_(ids), PlacementApplication.outcome == "selected")
            )
        ).scalar_one()
    else:
        active_registrations = final_selections = 0
    return {
        "colleges": [{"id": c.id, "name": c.name} for c in colleges],
        "students": linked, "profiles_finished": finished, "profiles_essential_completed": essential_done,
        "profiles_full_completed": finished, "pending_changes": pending,
        "drives": {s: drives.get(s, 0) for s in ("draft", "published", "closed", "cancelled")},
        "upcoming": upcoming[:5], "flagged_interest": flagged, "waiting_links": waiting_links,
        "active_registrations": active_registrations, "final_selections": final_selections,
    }


async def college_details(db: AsyncSession, user: User) -> list[dict]:
    """The colleges a staff member works for: settings, domains and the placement team."""
    scope = await reviewer_scope(db, user)
    stmt = select(Institution).where(Institution.status == "approved").order_by(Institution.name)
    if scope is not None:
        stmt = stmt.where(Institution.id.in_(scope))
    out = []
    for college in (await db.execute(stmt)).scalars():
        domains = (
            await db.execute(
                select(InstitutionDomain).where(InstitutionDomain.institution_id == college.id)
                .order_by(InstitutionDomain.domain)
            )
        ).scalars()
        team = (
            await db.execute(
                select(FacultyMembership, User.full_name)
                .join(User, User.id == FacultyMembership.user_id)
                .where(FacultyMembership.institution_id == college.id, FacultyMembership.status == "approved")
                .order_by(User.full_name)
            )
        ).all()
        counts = dict(
            (
                await db.execute(
                    select(StudentMembership.status, func.count()).where(
                        StudentMembership.institution_id == college.id,
                        StudentMembership.status.in_(("approved", "pending_approval")),
                    ).group_by(StudentMembership.status)
                )
            ).all()
        )
        out.append({
            "id": college.id, "name": college.name, "grading_scale": college.grading_scale,
            "cgpa_rule": college.cgpa_rule, "auto_link_enabled": college.auto_link_enabled,
            "roster_enabled": college.roster_enabled,
            "domains": [{"domain": d.domain, "kind": d.kind} for d in domains],
            "team": [
                {"name": name, "designation": row.designation, "email": row.institutional_email,
                 "since": row.decided_at, "is_you": row.user_id == user.id}
                for row, name in team
            ],
            "students": counts.get("approved", 0), "waiting_links": counts.get("pending_approval", 0),
        })
    return out


def _verification_state(profile: Optional[PlacementProfile]) -> str:
    if profile is None:
        return "none"
    states = profile.verification or {}
    return "verified" if any(v == "verified" for v in states.values()) else "self_reported"


def _completion_state(profile: Optional[PlacementProfile]) -> str:
    if profile is None or (profile.wizard_step <= 1 and profile.completed_at is None):
        return "not_started"
    return "finished" if profile.completed_at is not None else "in_progress"


async def directory(
    db: AsyncSession, user: User, institution_id=None, search: Optional[str] = None, branch: Optional[str] = None,
    batch: Optional[int] = None, verification: Optional[str] = None, completion: Optional[str] = None,
    limit: int = 50, offset: int = 0,
) -> dict:
    institution_id = await _pick_institution(db, user, institution_id)
    pending_by_user = dict(
        (
            await db.execute(
                select(AcademicChangeRequest.user_id, func.count()).where(
                    AcademicChangeRequest.status == "pending",
                    AcademicChangeRequest.institution_id == institution_id,
                ).group_by(AcademicChangeRequest.user_id)
            )
        ).all()
    )
    everyone = await members(db, institution_id)
    branches = sorted({p.branch for _u, _m, p in everyone if p is not None and p.branch})
    batches = sorted({p.graduation_year for _u, _m, p in everyone if p is not None and p.graduation_year})
    needle = (search or "").strip().lower()
    rows = []
    for member, membership, profile in everyone:
        if needle and needle not in member.full_name.lower() and needle not in membership.roll_number.lower():
            continue
        if branch and (profile is None or (profile.branch or "").lower() != branch.lower()):
            continue
        if batch and (profile is None or profile.graduation_year != batch):
            continue
        state = _verification_state(profile)
        pending = pending_by_user.get(member.id, 0)
        if verification == "pending_changes" and not pending:
            continue
        if verification in ("verified", "self_reported", "none") and state != verification:
            continue
        done = _completion_state(profile)
        ess_done = essential_progress(member, profile)["complete"]
        adv_done = bool(profile is not None and profile.completed_at is not None)
        p_status = "full_completed" if adv_done else ("essential_completed" if ess_done else "essential_pending")
        if completion in ("finished", "in_progress", "not_started") and done != completion:
            continue
        if completion in ("essential_pending", "essential_completed", "full_completed") and p_status != completion:
            continue
        row = _student_row(member, membership, profile)
        stamp = profile.updated_at.isoformat() if profile and profile.updated_at else ""
        state_token = f"{state}:{done}:{stamp}"
        row.update(
            verification=state,
            pending_changes=pending,
            completion=done,
            state_token=state_token,
            membership_status=membership.status,
            essential_complete=ess_done,
            advanced_complete=adv_done,
            profile_status=p_status,
            profile_status_label=PROFILE_STATUS_LABELS[p_status],
        )
        rows.append(row)
    return {
        "institution_id": institution_id, "total": len(rows), "students": rows[offset: offset + limit],
        "branches": branches, "batches": batches,
    }


# ------------------------------------------------------------------ students

def _can_apply(
    drive: CampusDrive,
    result: str,
    app: Optional[PlacementApplication],
    advanced_complete: bool = True,
) -> bool:
    deadline = _aware(drive.deadline)
    reg_open = _aware(drive.registration_open_at)
    now = utcnow()
    open_now = drive.status == "published" and (deadline is None or deadline > now) and (reg_open is None or reg_open <= now)
    taken = app is not None and app.status in ("interested", "shortlisted", "not_shortlisted")
    return open_now and result == ELIGIBLE and not taken and advanced_complete


async def my_drives(db: AsyncSession, user: User, dashboard: bool = False) -> dict:
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts do not take part in campus drives.")
    institution_id = await _approved_institution_id(db, user.id)
    if institution_id is None:
        if not dashboard:
            return {"linked": False, "college": None, "drives": []}
        membership = (await db.execute(select(StudentMembership).where(StudentMembership.user_id == user.id)
                                       .order_by(desc(StudentMembership.created_at)).limit(1))).scalar_one_or_none()
        college = await db.get(Institution, membership.institution_id) if membership else None
        state = membership.status if membership else "none"
        if state == "approved":
            state = "college_paused"
        return {"linked": False, "college": college.name if college else None, "drives": [], "link_state": state,
                "announcements": []}
    college = await db.get(Institution, institution_id)
    profile = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))
    ).scalar_one_or_none()
    career = (
        await db.execute(select(Profile).where(Profile.user_id == user.id))
    ).scalar_one_or_none()
    has_skills = bool(career and career.skills)
    has_resume = (
        await db.execute(select(Resume.id).where(Resume.user_id == user.id).limit(1))
    ).scalar_one_or_none() is not None
    values = profile_values(profile)
    advanced_complete = bool(profile is not None and profile.completed_at is not None)
    drives = (
        await db.execute(
            select(CampusDrive)
            .where(CampusDrive.institution_id == institution_id, CampusDrive.status.in_(("published", "closed")))
            .order_by(desc(CampusDrive.published_at))
            .limit(100)
        )
    ).scalars().all()
    apps = {
        a.drive_id: a
        for a in (await db.execute(select(PlacementApplication).where(PlacementApplication.user_id == user.id))).scalars()
    }
    versions = [(drive.id, drive.criteria_version) for drive in drives]
    criteria_by_drive = {}
    results_by_drive = {}
    if versions:
        criteria_by_drive = {row.drive_id: criteria_dict(row) for row in (await db.execute(select(EligibilityCriteria).where(
            tuple_(EligibilityCriteria.drive_id, EligibilityCriteria.version).in_(versions)
        ))).scalars()}
        results_by_drive = {row.drive_id: {user.id: row} for row in (await db.execute(select(EligibilityResult).where(
            EligibilityResult.user_id == user.id, tuple_(EligibilityResult.drive_id, EligibilityResult.criteria_version).in_(versions)
        ))).scalars()}
    now, out = utcnow(), []
    for drive in drives:
        criteria = criteria_by_drive.get(drive.id, {})
        outcome = evaluate(criteria, values)
        app = apps.get(drive.id)
        if drive.status == "published":
            await _store_result(db, drive, user.id, outcome, now, results_by_drive.get(drive.id, {}))
            _flag(app, outcome)
        req_gaps = missing_requirements(
            criteria,
            values,
            has_skills=has_skills,
            has_resume=has_resume,
            mandatory_skills=drive.mandatory_skills,
            required_documents=drive.required_documents,
        )
        out.append({
            "id": drive.id, "title": drive.title, "company_name": drive.company_name, "job_type": drive.job_type,
            "location": drive.location, "compensation": drive.compensation, "description": drive.description,
            "deadline": _aware(drive.deadline), "status": drive.status, "summary": criteria_summary(criteria),
            "result": outcome["result"], "reasons": outcome["reasons"],
            "missing_fields": req_gaps["missing_fields"],
            "unverified_fields": req_gaps["unverified_fields"],
            "advanced_profile_complete": advanced_complete,
            "application": app.status if app else None, "outcome": app.outcome if app else None,
            "can_apply": _can_apply(drive, outcome["result"], app, advanced_complete=advanced_complete),
            **({"rounds": [{key: round_data[key] for key in ("name", "kind", "venue_or_link", "start_at", "scheduled_at", "date")
                           if isinstance(round_data.get(key), str)} for round_data in (drive.rounds or []) if isinstance(round_data, dict)]
                          if app and app.status == "shortlisted" else [], "registration_open_at": _aware(drive.registration_open_at),
                "withdrawal_deadline": _aware(drive.withdrawal_deadline)} if dashboard else {}),
        })
    response = {"linked": True, "college": college.name if college else None, "drives": out}
    if dashboard:
        announcements = (await db.execute(select(Notification).where(
            Notification.user_id == user.id, Notification.link_url == "/campus-placements"
        ).order_by(desc(Notification.created_at)).limit(20))).scalars().all()
        response.update(link_state="approved", announcements=[{"id": row.id, "title": row.title, "message": row.message,
                               "created_at": row.created_at, "is_read": row.is_read} for row in announcements])
    await db.commit()
    return response


async def _my_drive(db: AsyncSession, user: User, drive_id) -> CampusDrive:
    institution_id = await _approved_institution_id(db, user.id)
    drive = await db.get(CampusDrive, drive_id)
    if (
        institution_id is None or drive is None or drive.institution_id != institution_id
        or drive.status not in ("published", "closed")
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Drive not found.")
    return drive


async def express_interest(db: AsyncSession, user: User, drive_id, custom_answers: Optional[dict] = None) -> dict:
    drive = await _my_drive(db, user, drive_id)
    now = utcnow()
    reg_open = _aware(drive.registration_open_at)
    deadline = _aware(drive.deadline)
    if drive.status != "published" or (reg_open is not None and reg_open > now) or (deadline is not None and deadline <= now):
        raise HTTPException(status.HTTP_409_CONFLICT, "This drive is no longer taking interest.")
    if drive.registration_cap is not None:
        current_count = (await db.execute(select(func.count()).select_from(PlacementApplication).where(
            PlacementApplication.drive_id == drive.id, PlacementApplication.status.in_(("interested", "shortlisted"))
        ))).scalar_one()
        if current_count >= drive.registration_cap:
            raise HTTPException(status.HTTP_409_CONFLICT, "Registration cap has been reached for this drive.")
    profile = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))
    ).scalar_one_or_none()
    if profile is None or profile.completed_at is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Complete your Advanced Placement Profile (all 8 sections) before applying for campus drive shortlisting.",
        )
    outcome = evaluate(await _current_criteria(db, drive), profile_values(profile))
    stored = (await db.execute(select(EligibilityResult).where(
        EligibilityResult.drive_id == drive.id, EligibilityResult.user_id == user.id,
        EligibilityResult.criteria_version == drive.criteria_version,
    ))).scalar_one_or_none()
    if stored and stored.override_result:
        effective = stored.override_result
    else:
        await _store_result(db, drive, user.id, outcome, now)
        effective = outcome["result"]
    if effective != ELIGIBLE:
        await db.commit()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You can show interest once you are eligible and your details are verified: "
            + "; ".join(outcome["reasons"]),
        )
    app = (
        await db.execute(
            select(PlacementApplication).where(
                PlacementApplication.drive_id == drive.id, PlacementApplication.user_id == user.id
            )
        )
    ).scalar_one_or_none()
    if app is not None and app.status != "withdrawn":
        raise HTTPException(status.HTTP_409_CONFLICT, "You have already shown interest.")
    if app is None:
        app = PlacementApplication(drive_id=drive.id, user_id=user.id)
        db.add(app)
    app.status = "interested"
    app.interest_at = now
    app.needs_review = False
    app.review_note = None
    if custom_answers is not None:
        app.custom_answers = custom_answers
    try:
        await db.commit()
    except IntegrityError:
        # A second click got there first.
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You have already shown interest.")
    return {"drive_id": drive.id, "application": app.status}


async def withdraw_interest(db: AsyncSession, user: User, drive_id) -> dict:
    drive = await _my_drive(db, user, drive_id)
    withdraw_dl = _aware(drive.withdrawal_deadline)
    if withdraw_dl is not None and withdraw_dl <= utcnow():
        raise HTTPException(status.HTTP_409_CONFLICT, "The withdrawal deadline has passed.")
    app = (
        await db.execute(
            select(PlacementApplication).where(
                PlacementApplication.drive_id == drive.id, PlacementApplication.user_id == user.id
            )
        )
    ).scalar_one_or_none()
    if not app or app.status != "interested":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only interest that is not shortlisted yet can be withdrawn.")
    app.status = "withdrawn"
    await db.commit()
    return {"drive_id": drive.id, "application": app.status}


async def override_eligibility(db: AsyncSession, user: User, drive_id, student_id, result: str, reason: str) -> dict:
    if result not in (ELIGIBLE, INELIGIBLE, NEEDS_REVIEW):
        _bad("Choose a valid eligibility result.")
    clean_reason = (reason or "").strip()
    if not clean_reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason for the manual override.")
    drive = await _drive_in_scope(db, user, drive_id)
    membership = (await db.execute(select(StudentMembership).where(
        StudentMembership.user_id == student_id,
        StudentMembership.institution_id == drive.institution_id,
        StudentMembership.status == "approved",
    ))).scalar_one_or_none()
    if not membership:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found in this college.")
    row = (await db.execute(select(EligibilityResult).where(
        EligibilityResult.drive_id == drive.id,
        EligibilityResult.user_id == student_id,
        EligibilityResult.criteria_version == drive.criteria_version,
    ))).scalar_one_or_none()
    now = utcnow()
    if row is None:
        profile = (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == student_id))).scalar_one_or_none()
        outcome = evaluate(await _current_criteria(db, drive), profile_values(profile))
        row = EligibilityResult(
            drive_id=drive.id, user_id=student_id, criteria_version=drive.criteria_version,
            result=outcome["result"], reasons=outcome["reasons"], evaluated_at=now,
        )
        db.add(row)
    row.override_result = result
    row.override_reason = clean_reason
    row.override_by = user.id
    row.override_at = now
    await db.commit()
    return {
        "user_id": student_id, "original_result": row.result, "override_result": row.override_result,
        "override_reason": row.override_reason, "override_at": row.override_at,
    }


async def set_round_result(
    db: AsyncSession, user: User, drive_id, student_id, round_name: str,
    attendance: str, status_val: str, notes: Optional[str] = None,
) -> dict:
    clean_round = (round_name or "").strip()
    if not clean_round:
        _bad("Round name is required.")
    if attendance not in ("present", "absent"):
        _bad("Attendance must be present or absent.")
    if status_val not in ("pass", "fail", "absent", "pending"):
        _bad("Round status must be pass, fail, absent, or pending.")
    drive = await _drive_in_scope(db, user, drive_id)
    app = (await db.execute(select(PlacementApplication).where(
        PlacementApplication.drive_id == drive.id, PlacementApplication.user_id == student_id
    ))).scalar_one_or_none()
    if not app or app.status not in ("interested", "shortlisted"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student registration not found for this drive.")
    current = dict(app.round_results or {})
    current[clean_round] = {
        "attendance": attendance,
        "status": "absent" if attendance == "absent" else status_val,
        "notes": (notes or "").strip() or None,
        "updated_at": utcnow().isoformat(),
    }
    app.round_results = current
    await db.commit()
    return {"user_id": student_id, "round_results": app.round_results}


async def import_round_results(
    db: AsyncSession, user: User, drive_id, csv_text: str, preview_token: Optional[str] = None
) -> dict:
    import csv as _csv
    import hashlib
    import io as _io
    import json as _json
    from uuid import UUID as _UUID

    drive = await _drive_in_scope(db, user, drive_id)
    reader = _csv.DictReader(_io.StringIO((csv_text or "").lstrip("\ufeff"), newline=""))
    required = {"roll_number", "round_name", "attendance", "status"}
    if not reader.fieldnames or not required.issubset(reader.fieldnames):
        _bad("CSV must include roll_number, round_name, attendance, and status columns.")
    by_roll = {
        m.roll_number.upper(): (u.id, m.roll_number)
        for u, m, _p in await members(db, drive.institution_id)
    }
    apps = {
        a.user_id: a
        for a in (await db.execute(select(PlacementApplication).where(PlacementApplication.drive_id == drive.id))).scalars()
    }
    valid, errors = [], []
    for idx, raw in enumerate(reader, 2):
        roll = (raw.get("roll_number") or "").strip().upper()
        rname = (raw.get("round_name") or "").strip()
        att = (raw.get("attendance") or "").strip().lower()
        st = (raw.get("status") or "").strip().lower()
        notes = (raw.get("notes") or "").strip() or None
        if not roll or roll not in by_roll:
            errors.append({"row": idx, "message": "Unknown roll number in this college."})
            continue
        uid = by_roll[roll][0]
        app = apps.get(uid)
        if not app or app.status not in ("interested", "shortlisted"):
            errors.append({"row": idx, "message": "Student is not registered for this drive."})
            continue
        if not rname or att not in ("present", "absent") or st not in ("pass", "fail", "absent", "pending"):
            errors.append({"row": idx, "message": "Invalid round name, attendance, or status."})
            continue
        valid.append({"row": idx, "user_id": str(uid), "roll_number": roll, "round_name": rname,
                      "attendance": att, "status": "absent" if att == "absent" else st, "notes": notes})
    fp = hashlib.sha256(_json.dumps([str(drive.id), valid, errors], sort_keys=True).encode()).hexdigest()
    if preview_token is None:
        return {"preview_token": fp, "valid": valid, "errors": errors}
    if preview_token != fp or errors:
        raise HTTPException(status.HTTP_409_CONFLICT, "Preview again and fix all errors before importing.")
    now_iso = utcnow().isoformat()
    for item in valid:
        app = apps[_UUID(item["user_id"]) if isinstance(item["user_id"], str) else item["user_id"]]
        current = dict(app.round_results or {})
        current[item["round_name"]] = {
            "attendance": item["attendance"], "status": item["status"],
            "notes": item["notes"], "updated_at": now_iso,
        }
        app.round_results = current
    await db.commit()
    return {"updated": len(valid)}


# ------------------------------------------------------------------ student dashboard (P5)

LINK_STATES = (
    "none", "pending_email", "pending_approval", "approved", "change_pending", "rejected", "revoked", "college_paused",
)


async def my_summary(db: AsyncSession, user: User) -> dict:
    """Everything the dashboard campus card needs in one call. Never writes."""
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts do not take part in campus drives.")
    membership = (
        await db.execute(
            select(StudentMembership).where(StudentMembership.user_id == user.id)
            .order_by(desc(StudentMembership.created_at)).limit(1)
        )
    ).scalar_one_or_none()
    empty = {"open_drives": 0, "eligible": 0, "interested": 0, "shortlisted": 0}
    if membership is None:
        return {"state": "none", "college": None, "roll_number": None, "reason": None, "counts": empty, "upcoming": []}
    college = await db.get(Institution, membership.institution_id)
    state = membership.status
    if state == "approved":
        if not college or college.status != "approved":
            state = "college_paused"
        else:
            change = (
                await db.execute(
                    select(MembershipRequest.id).where(
                        MembershipRequest.user_id == user.id, MembershipRequest.status.in_(OPEN_CHANGE_STATUSES)
                    ).limit(1)
                )
            ).scalar_one_or_none()
            if change is not None:
                state = "change_pending"
    out = {
        "state": state, "college": college.name if college else None, "roll_number": membership.roll_number,
        "reason": membership.reason if state in ("rejected", "revoked") else None, "counts": dict(empty), "upcoming": [],
    }
    if state not in ("approved", "change_pending"):
        return out
    profile = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))
    ).scalar_one_or_none()
    career = (
        await db.execute(select(Profile).where(Profile.user_id == user.id))
    ).scalar_one_or_none()
    has_skills = bool(career and career.skills)
    has_resume = (
        await db.execute(select(Resume.id).where(Resume.user_id == user.id).limit(1))
    ).scalar_one_or_none() is not None
    values = profile_values(profile)
    drives = (
        await db.execute(
            select(CampusDrive).where(
                CampusDrive.institution_id == membership.institution_id, CampusDrive.status == "published"
            )
        )
    ).scalars().all()
    apps = {
        a.drive_id: a
        for a in (await db.execute(select(PlacementApplication).where(PlacementApplication.user_id == user.id))).scalars()
    }
    for app in apps.values():
        if app.status in ("interested", "shortlisted"):
            out["counts"]["interested"] += 1
        if app.status == "shortlisted":
            out["counts"]["shortlisted"] += 1
    now, upcoming = utcnow(), []
    for drive in drives:
        result = evaluate(await _current_criteria(db, drive), values)["result"]
        out["counts"]["open_drives"] += 1
        out["counts"]["eligible"] += 1 if result == ELIGIBLE else 0
        deadline = _aware(drive.deadline)
        if deadline is None or deadline > now:
            app = apps.get(drive.id)
            upcoming.append({
                "id": drive.id, "title": drive.title, "company_name": drive.company_name, "deadline": deadline,
                "result": result, "application": app.status if app else None,
            })
    far = datetime.max.replace(tzinfo=timezone.utc)
    out["upcoming"] = sorted(upcoming, key=lambda d: d["deadline"] or far)[:3]
    return out


# ------------------------------------------------------------------ pilot (P6)

async def pilot_metrics(db: AsyncSession, user: User, institution_id=None) -> dict:
    """Numbers for the pilot review: profile completion, verification, and how drives move."""
    institution_id = await _pick_institution(db, user, institution_id)
    everyone = await members(db, institution_id)
    total = len(everyone)
    started = sum(1 for _u, _m, p in everyone if _completion_state(p) != "not_started")
    finished = sum(1 for _u, _m, p in everyone if _completion_state(p) == "finished")
    essential_done = sum(1 for u, _m, p in everyone if essential_progress(u, p)["complete"])
    verified = sum(1 for _u, _m, p in everyone if _verification_state(p) == "verified")
    drive_ids = list(
        (await db.execute(select(CampusDrive.id).where(
            CampusDrive.institution_id == institution_id, CampusDrive.status.in_(("published", "closed"))
        ))).scalars()
    )
    statuses: dict = {}
    if drive_ids:
        for state, count in (
            await db.execute(
                select(PlacementApplication.status, func.count())
                .where(PlacementApplication.drive_id.in_(drive_ids)).group_by(PlacementApplication.status)
            )
        ).all():
            statuses[state] = count
    selected = 0
    if drive_ids:
        selected = (
            await db.execute(select(func.count()).select_from(PlacementApplication).where(
                PlacementApplication.drive_id.in_(drive_ids), PlacementApplication.outcome == "selected"
            ))
        ).scalar_one()
    interested = statuses.get("interested", 0) + statuses.get("shortlisted", 0)

    def pct(part, whole):
        return round(100 * part / whole) if whole else 0

    return {
        "students": total, "profiles_started": started, "profiles_finished": finished,
        "profiles_essential_completed": essential_done,
        "profiles_with_verified_details": verified,
        "percent_finished": pct(finished, total), "percent_essential_completed": pct(essential_done, total),
        "percent_verified": pct(verified, total),
        "drives_run": len(drive_ids), "interested": interested, "shortlisted": statuses.get("shortlisted", 0),
        "selected": selected, "percent_shortlisted": pct(statuses.get("shortlisted", 0), interested),
    }


async def compare_with_list(db: AsyncSession, user: User, drive_id, roll_numbers: list) -> dict:
    """Compare the engine's eligible list with the college's own list of roll numbers (pilot agreement check)."""
    data = await drive_students(db, user, drive_id, "all", None)
    wanted = {str(r).strip().upper() for r in roll_numbers if str(r).strip()}
    by_roll = {row["roll_number"].upper(): row for row in data["students"]}
    engine = {roll for roll, row in by_roll.items() if row["result"] == ELIGIBLE}

    def brief(roll):
        row = by_roll.get(roll)
        if row is None:
            return {"roll_number": roll, "name": None, "result": None, "reasons": ["Not a linked student"]}
        return {"roll_number": row["roll_number"], "name": row["name"], "result": row["result"], "reasons": row["reasons"]}

    both = sorted(wanted & engine)
    only_list = sorted(wanted - engine)
    only_engine = sorted(engine - wanted)
    union = len(wanted | engine)
    return {
        "agree": len(both), "only_on_your_list": [brief(r) for r in only_list],
        "only_eligible_here": [brief(r) for r in only_engine],
        "agreement_percent": round(100 * len(both) / union) if union else 100,
    }
