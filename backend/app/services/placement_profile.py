"""Placement profile: wizard steps, progress, verification and academic change requests (2.0, P2).

Rules:
- Null means "not told yet". A student says "none" with 0 backlogs or "Not applicable" for 12th, never by leaving
  a field empty.
- The college comes from the approved student link on every save, never from the request.
- A verified academic field keeps its value. Editing it opens a change request; the value changes only when an
  admin or approved faculty of the student's college approves.
- Faculty only see and decide students of their own approved colleges.
"""
import json
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select, update
from sqlalchemy.orm import load_only
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.profile_links import normalize_profile_url
from app.models.institution import Institution, StudentMembership, StudentRoster
from app.models.notification import Notification
from app.models.placement_profile import (
    VERIFIABLE_FIELDS,
    AcademicChangeRequest,
    PlacementProfile,
)
from app.models.profile import Profile
from app.models.resume import Resume
from app.models.user import User, UserRole
from app.services.academic_names import (
    branch_from_degree, branch_key, degree_key, standard_branch, standard_degree,
)
from app.services.institutions import approved_faculty_institution_ids

TOTAL_STEPS = 8
STEP_FIELDS = {
    1: ("full_name", "phone", "current_city"),
    2: ("degree", "branch", "specialization", "graduation_year"),
    3: ("cgpa", "cgpa_scale", "tenth_score", "tenth_scale", "twelfth_route", "twelfth_score", "twelfth_scale",
        "diploma_score", "diploma_scale"),
    4: ("active_backlogs", "historical_backlogs", "education_gap_months"),
    5: ("skills",),
    6: ("has_experience", "resume_details"),
    7: ("github_url", "linkedin_url", "portfolio_url"),
    8: ("placement_status", "preferences"),
}
STEP_NAMES = {
    1: "Personal", 2: "Education", 3: "Academics", 4: "History",
    5: "Skills", 6: "Experience", 7: "Resume and links", 8: "Preferences",
}
ESSENTIAL_FIELDS = (
    "full_name", "phone", "degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "active_backlogs",
)
ESSENTIAL_REQUIRED_FIELDS = (
    "full_name", "phone", "degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "active_backlogs",
)
ESSENTIAL_VERIFIABLE_FIELDS = (
    "degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "active_backlogs",
)
PROFILE_STATUS_LABELS = {
    "essential_pending": "Essential Profile Pending",
    "essential_completed": "Essential Profile Completed",
    "full_completed": "Full Profile Completed",
}
SCALE_MAX = {"percent": 100.0, "10": 10.0, "5": 5.0, "4": 4.0}
PROFILE_FIELDS = {
    "phone", "current_city", "degree", "branch", "specialization", "graduation_year", "cgpa", "cgpa_scale",
    "tenth_score", "tenth_scale", "twelfth_route", "twelfth_score", "twelfth_scale", "diploma_score",
    "diploma_scale", "active_backlogs", "historical_backlogs", "education_gap_months", "has_experience",
    "placement_status", "preferences", "resume_details",
}
LABELS = {
    "full_name": "Full name", "phone": "Phone number", "current_city": "Current city", "degree": "Degree",
    "branch": "Branch", "specialization": "Specialization", "graduation_year": "Graduation year",
    "cgpa": "CGPA", "cgpa_scale": "CGPA scale", "tenth_score": "10th score", "tenth_scale": "10th scale",
    "twelfth_route": "After 10th", "twelfth_score": "12th score", "twelfth_scale": "12th scale",
    "diploma_score": "Diploma score", "diploma_scale": "Diploma scale", "active_backlogs": "Active backlogs",
    "historical_backlogs": "Backlogs ever", "education_gap_months": "Education gap",
    "skills": "Skills", "has_experience": "Experience", "resume": "Resume", "links": "A profile link",
    "placement_status": "Placement status", "preferred_roles": "Preferred roles",
}
FIELD_STEP = {field: step for step, fields in STEP_FIELDS.items() for field in fields}
FIELD_STEP.update({"resume": 7, "links": 7, "preferred_roles": 8})


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _is_student(user: User) -> bool:
    return user.role != UserRole.ADMIN


async def _approved_institution_id(db: AsyncSession, user_id) -> Optional[Any]:
    return (
        await db.execute(
            select(StudentMembership.institution_id)
            .join(Institution, Institution.id == StudentMembership.institution_id)
            .where(
                StudentMembership.user_id == user_id,
                StudentMembership.status == "approved",
                Institution.status == "approved",
            )
        )
    ).scalar_one_or_none()


async def get_or_create(db: AsyncSession, user: User) -> PlacementProfile:
    if not _is_student(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts do not have a placement profile.")
    row = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))
    ).scalar_one_or_none()
    if row is None:
        row = PlacementProfile(user_id=user.id, preferences={}, verification={}, wizard_step=1)
        db.add(row)
        await db.flush()
    row.institution_id = await _approved_institution_id(db, user.id)
    return row


async def _career_profile(db: AsyncSession, user: User) -> Optional[Profile]:
    return (await db.execute(select(Profile).where(Profile.user_id == user.id))).scalar_one_or_none()


async def _resume(db: AsyncSession, user: User) -> Optional[Resume]:
    """Only the columns the dashboard reads. A full resume holds large JSON sections, and this runs on every login."""
    return (
        await db.execute(
            select(Resume)
            .options(load_only(Resume.id, Resume.title, Resume.experience, Resume.internships, Resume.is_primary,
                               Resume.updated_at))
            .where(Resume.user_id == user.id)
            .order_by(desc(Resume.is_primary), desc(Resume.updated_at))
            .limit(1)
        )
    ).scalars().first()


def resume_summary(resume: Optional[Resume]) -> dict:
    if not resume:
        return {"has_resume": False, "title": None, "experience": []}
    items = []
    for entry in list(resume.experience or []) + list(resume.internships or []):
        if isinstance(entry, dict):
            role = str(entry.get("role") or entry.get("title") or entry.get("position") or "").strip()
            company = str(entry.get("company") or entry.get("organization") or "").strip()
            label = ", ".join(part for part in (role, company) if part)
            if label:
                items.append(label[:160])
    return {"has_resume": True, "title": resume.title, "experience": items[:6]}


# ------------------------------------------------------------------ validation

def _clean_text(value, limit: int) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Expected text.")
    value = " ".join(value.split())
    if len(value) > limit:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Keep it under {limit} characters.")
    return value or None


def _clean_int(field: str, value, low: int, high: int) -> Optional[int]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{LABELS[field]} must be a whole number.")
    value = int(value)
    if not low <= value <= high:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{LABELS[field]} must be between {low} and {high}.")
    return value


def _clean_number(field: str, value) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{LABELS[field]} must be a number.")
    if value < 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{LABELS[field]} cannot be negative.")
    return round(float(value), 2)


def _clean_choice(field: str, value, choices) -> Optional[str]:
    if value is None:
        return None
    if value not in choices:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Choose a valid {LABELS[field].lower()}.")
    return value


def _clean_list(value, limit_items: int, limit_len: int) -> list:
    if value is None:
        return []
    if not isinstance(value, list):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Expected a list.")
    out = []
    for item in value:
        if not isinstance(item, str):
            continue
        item = " ".join(item.split())[:limit_len]
        if item and item.lower() not in {x.lower() for x in out}:
            out.append(item)
            if len(out) >= limit_items:
                break
    return out[:limit_items]


async def student_membership_context(db: AsyncSession, user: User) -> tuple[Optional[StudentMembership], Optional[Institution], Optional[StudentRoster]]:
    """Read-only lookup of the student's latest college link and matching roster record (for display/prefill only)."""
    membership = (
        await db.execute(
            select(StudentMembership)
            .where(StudentMembership.user_id == user.id)
            .order_by(desc(StudentMembership.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    institution = await db.get(Institution, membership.institution_id) if membership else None
    roster = (
        await db.execute(select(StudentRoster).where(StudentRoster.claimed_user_id == user.id))
    ).scalar_one_or_none()
    if roster is None and membership is not None and membership.status in ("pending_approval", "approved"):
        if membership.email_verified_at is not None:
            candidate = (
                await db.execute(
                    select(StudentRoster).where(
                        StudentRoster.institution_id == membership.institution_id,
                        StudentRoster.roll_number == membership.roll_number,
                        StudentRoster.email == (membership.institutional_email or "").strip().lower(),
                        StudentRoster.active.is_(True),
                    )
                )
            ).scalar_one_or_none()
            if candidate is not None and candidate.claimed_user_id in (None, user.id):
                roster = candidate
    return membership, institution, roster


def college_link_read(membership: Optional[StudentMembership], institution: Optional[Institution]) -> dict:
    if membership is None:
        return {
            "status": "none",
            "institution_id": None,
            "institution_name": None,
            "institutional_email": None,
            "roll_number": None,
            "reason": None,
            "verified": False,
        }
    verified = bool(membership.status == "approved" and institution is not None and institution.status == "approved")
    return {
        "status": membership.status,
        "institution_id": str(membership.institution_id),
        "institution_name": institution.name if institution else None,
        "institutional_email": membership.institutional_email,
        "roll_number": membership.roll_number,
        "reason": membership.reason if membership.status in ("rejected", "revoked") else None,
        "verified": verified,
    }


def prefill_values(
    user: User,
    profile: PlacementProfile,
    career: Optional[Profile],
    roster: Optional[StudentRoster],
    membership: Optional[StudentMembership] = None,
) -> tuple[dict, dict]:
    """Return suggested values and field sources without overwriting saved placement profile data."""
    overrides: dict = {}
    sources: dict = {}
    if (user.full_name or "").strip():
        sources["full_name"] = "account"
    if (user.email or "").strip():
        sources["email"] = "account"
    if membership is not None and membership.roll_number:
        sources["roll_number"] = "college_link"
    for field in ("phone", "cgpa", "cgpa_scale", "active_backlogs"):
        if getattr(profile, field, None) is not None and getattr(profile, field, None) != "":
            sources[field] = "placement_profile"

    # Degree
    if profile.degree:
        sources["degree"] = "placement_profile"
    elif roster and roster.degree:
        overrides["degree"] = (standard_degree(roster.degree) or roster.degree)[:100]
        sources["degree"] = "roster"
    elif career and career.degree:
        overrides["degree"] = (standard_degree(career.degree) or career.degree)[:100]
        sources["degree"] = "career_profile"

    # Branch
    if profile.branch:
        sources["branch"] = "placement_profile"
    elif roster and roster.branch:
        overrides["branch"] = standard_branch(roster.branch)
        sources["branch"] = "roster"

    # Graduation year
    if profile.graduation_year is not None:
        sources["graduation_year"] = "placement_profile"
    elif roster and roster.graduation_year is not None:
        overrides["graduation_year"] = roster.graduation_year
        sources["graduation_year"] = "roster"
    elif career and career.graduation_year is not None:
        overrides["graduation_year"] = career.graduation_year
        sources["graduation_year"] = "career_profile"

    return overrides, sources


def _clean_fields(data: dict) -> dict:
    """Validates any subset of placement profile fields."""
    out: dict = {}
    for field, value in data.items():
        if field == "full_name":
            name = _clean_text(value, 120)
            if not name or len(name) < 2:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter your full name.")
            out[field] = name
        elif field == "phone":
            phone = _clean_text(value, 20)
            if phone and not all(ch.isdigit() or ch in "+- " for ch in phone):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a phone number with digits only.")
            if phone and sum(ch.isdigit() for ch in phone) < 7:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter the full phone number.")
            out[field] = phone
        elif field in ("current_city", "specialization"):
            out[field] = _clean_text(value, 120)
        elif field == "branch":
            out[field] = standard_branch(_clean_text(value, 120))
        elif field == "degree":
            out[field] = _clean_text(value, 100)
        elif field == "graduation_year":
            out[field] = _clean_int(field, value, 2000, 2040)
        elif field in ("cgpa", "tenth_score", "twelfth_score", "diploma_score"):
            out[field] = _clean_number(field, value)
        elif field == "cgpa_scale":
            out[field] = _clean_choice(field, value, ("10", "5", "4", "percent"))
        elif field in ("tenth_scale", "twelfth_scale", "diploma_scale"):
            out[field] = _clean_choice(field, value, tuple(SCALE_MAX))
        elif field == "twelfth_route":
            out[field] = _clean_choice(field, value, ("12th", "diploma", "not_applicable"))
        elif field in ("active_backlogs", "historical_backlogs"):
            out[field] = _clean_int(field, value, 0, 60)
        elif field == "education_gap_months":
            out[field] = _clean_int(field, value, 0, 240)
        elif field == "has_experience":
            if value is not None and not isinstance(value, bool):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Answer yes or no.")
            out[field] = value
        elif field == "resume_details":
            if not isinstance(value, dict) or set(value) - {"education", "projects", "internships", "experience", "certifications"}:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid resume details.")
            out[field] = {key: _clean_list(items, 20, 500) for key, items in value.items()}
        elif field == "skills":
            out[field] = _clean_list(value, 50, 60)
        elif field in ("github_url", "linkedin_url", "portfolio_url"):
            out[field] = _clean_text(value, 255)
        elif field == "placement_status":
            out[field] = _clean_choice(field, value, ("looking", "placed", "higher_studies", "not_interested"))
        elif field == "preferences":
            if value is None:
                value = {}
            if not isinstance(value, dict):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Preferences must be an object.")
            unknown = set(value) - {"roles", "locations", "job_types", "open_to_relocate"}
            if unknown:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown preference.")
            relocate = value.get("open_to_relocate")
            if relocate is not None and not isinstance(relocate, bool):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Answer yes or no for relocation.")
            out[field] = {
                "roles": _clean_list(value.get("roles"), 10, 80),
                "locations": _clean_list(value.get("locations"), 10, 80),
                "job_types": [t for t in _clean_list(value.get("job_types"), 4, 20)
                              if t in ("full_time", "internship", "contract", "part_time")],
                "open_to_relocate": relocate,
            }
    if out.get("degree"):
        # "B.Tech in Computer Science" is stored as degree B.Tech and branch CSE.
        inner = branch_from_degree(out["degree"])
        if inner and not out.get("branch"):
            out["branch"] = standard_branch(inner)
        out["degree"] = standard_degree(out["degree"])
    return out


def clean_step(step: int, data: dict) -> dict:
    """Checks one step's fields. Unknown fields are refused so a step cannot write another step's data."""
    if step not in STEP_FIELDS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown step.")
    extra = set(data) - set(STEP_FIELDS[step])
    if extra:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Not part of this step: {', '.join(sorted(extra))}.")
    return _clean_fields(data)


def _check_scores(values: dict) -> None:
    """A score must fit its scale. Checked on the merged values so a step can change both at once."""
    pairs = (("cgpa", "cgpa_scale"), ("tenth_score", "tenth_scale"),
             ("twelfth_score", "twelfth_scale"), ("diploma_score", "diploma_scale"))
    for score, scale in pairs:
        if values.get(score) is None:
            continue
        if not values.get(scale):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Choose the scale for your {LABELS[score]}.")
        if values[score] > SCALE_MAX[values[scale]]:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"{LABELS[score]} cannot be more than {SCALE_MAX[values[scale]]:g} on this scale.",
            )
    active, ever = values.get("active_backlogs"), values.get("historical_backlogs")
    if active is not None and ever is not None and ever < active:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Backlogs ever cannot be less than active backlogs.")


# ------------------------------------------------------------------ saving a step

def _encode(value) -> Optional[str]:
    return None if value is None else json.dumps(value)


def _decode(value: Optional[str]):
    return None if value is None else json.loads(value)


async def open_changes(db: AsyncSession, profile: PlacementProfile) -> list[AcademicChangeRequest]:
    return list(
        (
            await db.execute(
                select(AcademicChangeRequest)
                .where(AcademicChangeRequest.profile_id == profile.id, AcademicChangeRequest.status == "pending")
                .order_by(AcademicChangeRequest.created_at)
            )
        ).scalars()
    )


def _same_value(field: str, new, old) -> bool:
    """Equal, or the same degree or branch written another way ("Computer Science" and "CSE")."""
    if new == old:
        return True
    key = {"degree": degree_key, "branch": branch_key}.get(field)
    return bool(key and new and old and key(new) == key(old))


async def save_step(db: AsyncSession, user: User, step: int, data: dict, note: Optional[str] = None) -> dict:
    """Saves one wizard step. Returns which verified fields became change requests instead."""
    changes = clean_step(step, data)
    profile = await get_or_create(db, user)
    career = None

    verification = dict(profile.verification or {})
    merged = {f: getattr(profile, f) for f in PROFILE_FIELDS}
    requested = []
    for field, value in changes.items():
        if field in VERIFIABLE_FIELDS and verification.get(field) == "verified":
            if not _same_value(field, value, getattr(profile, field)):
                requested.append((field, value))
            continue
        if field in PROFILE_FIELDS:
            merged[field] = value
    _check_scores(merged)
    if requested:
        check = dict(merged)
        check.update(dict(requested))
        _check_scores(check)

    for field, value in changes.items():
        if field == "full_name":
            user.full_name = value
        elif field in ("skills", "github_url", "linkedin_url", "portfolio_url"):
            career = career or await _get_or_create_career_profile(db, user)
            if field == "skills":
                career.skills = value
            else:
                provider = field.split("_")[0]
                cleaned = normalize_profile_url(value, None if provider == "portfolio" else provider)
                if value and not cleaned:
                    raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a full link, like https://...")
                setattr(career, field, cleaned)
        elif field in PROFILE_FIELDS and not (field in VERIFIABLE_FIELDS and verification.get(field) == "verified"):
            setattr(profile, field, value)
            if field in VERIFIABLE_FIELDS:
                verification[field] = "self_reported"

    for field, value in requested:
        await _replace_open_change(db, profile, field)
        db.add(
            AcademicChangeRequest(
                user_id=user.id, profile_id=profile.id, institution_id=profile.institution_id, field=field,
                old_value=_encode(getattr(profile, field)), new_value=_encode(value),
                note=(note or "").strip()[:1000] or None, status="pending",
            )
        )
        verification[field] = "verified"  # the old value stays verified while the change waits

    profile.verification = verification
    profile.wizard_step = min(TOTAL_STEPS, max(profile.wizard_step or 1, step + 1))
    if step == TOTAL_STEPS and profile.completed_at is None:
        profile.completed_at = utcnow()
    await _rescreen(db, user.id)
    await db.commit()
    return {"requested": [field for field, _ in requested]}


async def save_essential(
    db: AsyncSession,
    user: User,
    data: dict,
    submit: bool = False,
    note: Optional[str] = None,
) -> dict:
    """Saves the Essential Placement Profile form (draft or submit).

    Verified academic fields keep their value and open change requests instead.
    Pending college links may save and submit freely, without granting college access.
    """
    extra = set(data) - set(ESSENTIAL_FIELDS)
    if extra:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Not part of the essential profile: {', '.join(sorted(extra))}.",
        )
    changes = _clean_fields(data)
    profile = await get_or_create(db, user)

    verification = dict(profile.verification or {})
    merged = {f: getattr(profile, f) for f in PROFILE_FIELDS}
    requested = []
    for field, value in changes.items():
        if field in VERIFIABLE_FIELDS and verification.get(field) == "verified":
            if not _same_value(field, value, getattr(profile, field)):
                requested.append((field, value))
            continue
        if field in PROFILE_FIELDS:
            merged[field] = value
    _check_scores(merged)
    if requested:
        check = dict(merged)
        check.update(dict(requested))
        _check_scores(check)

    if submit:
        final_name = changes.get("full_name", user.full_name)
        missing_labels = []
        if not (final_name or "").strip():
            missing_labels.append(LABELS["full_name"])
        if not merged.get("phone"):
            missing_labels.append(LABELS["phone"])
        if not merged.get("degree"):
            missing_labels.append(LABELS["degree"])
        if not merged.get("branch"):
            missing_labels.append(LABELS["branch"])
        if merged.get("graduation_year") is None:
            missing_labels.append(LABELS["graduation_year"])
        if merged.get("cgpa") is None or not merged.get("cgpa_scale"):
            missing_labels.append(LABELS["cgpa"])
        if merged.get("active_backlogs") is None:
            missing_labels.append(LABELS["active_backlogs"])
        if missing_labels:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"Complete these required essential details before submitting: {', '.join(missing_labels)}.",
            )

    for field, value in changes.items():
        if field == "full_name":
            user.full_name = value
        elif field in PROFILE_FIELDS and not (field in VERIFIABLE_FIELDS and verification.get(field) == "verified"):
            setattr(profile, field, value)
            if field in VERIFIABLE_FIELDS:
                verification[field] = "self_reported"

    for field, value in requested:
        await _replace_open_change(db, profile, field)
        db.add(
            AcademicChangeRequest(
                user_id=user.id, profile_id=profile.id, institution_id=profile.institution_id, field=field,
                old_value=_encode(getattr(profile, field)), new_value=_encode(value),
                note=(note or "").strip()[:1000] or None, status="pending",
            )
        )
        verification[field] = "verified"

    profile.verification = verification
    if submit:
        profile.wizard_step = min(TOTAL_STEPS, max(profile.wizard_step or 1, 5))
    elif any(v is not None and v != "" for k, v in changes.items() if k != "full_name"):
        profile.wizard_step = min(TOTAL_STEPS, max(profile.wizard_step or 1, 2))
    await _rescreen(db, user.id)
    await db.commit()
    return {"requested": [field for field, _ in requested]}


def essential_progress(user: User, profile: Optional[PlacementProfile]) -> dict:
    """Progress across the required Essential Placement Profile fields."""
    checks = [
        ("full_name", bool((user.full_name or "").strip())),
        ("phone", bool(profile and profile.phone)),
        ("degree", bool(profile and profile.degree)),
        ("branch", bool(profile and profile.branch)),
        ("graduation_year", bool(profile and profile.graduation_year is not None)),
        ("cgpa", bool(profile and profile.cgpa is not None and profile.cgpa_scale)),
        ("active_backlogs", bool(profile and profile.active_backlogs is not None)),
    ]
    done = sum(1 for _, ok in checks if ok)
    missing = [{"field": f, "label": LABELS[f], "step": FIELD_STEP[f]} for f, ok in checks if not ok]
    return {
        "percent": round(100 * done / len(checks)),
        "done": done,
        "total": len(checks),
        "complete": not missing,
        "missing": missing,
    }


def is_essential_complete(user: User, profile: Optional[PlacementProfile]) -> bool:
    return essential_progress(user, profile)["complete"]


def verification_summary(profile: Optional[PlacementProfile]) -> str:
    """Separate faculty verification state; completing essential details never marks a student verified."""
    if profile is None:
        return "none"
    states = profile.verification or {}
    verified_fields = {f for f, v in states.items() if v == "verified"}
    if not verified_fields:
        return "self_reported" if any(getattr(profile, f, None) is not None for f in VERIFIABLE_FIELDS) else "none"
    present_verifiable = [f for f in VERIFIABLE_FIELDS if getattr(profile, f, None) is not None]
    if present_verifiable and all(f in verified_fields for f in present_verifiable):
        return "verified"
    return "partially_verified"


def profile_status_info(
    user: User,
    profile: Optional[PlacementProfile],
    full_prog: Optional[dict] = None,
) -> dict:
    essential = essential_progress(user, profile)
    if full_prog is not None:
        full_complete = not full_prog["missing"]
    else:
        full_complete = bool(profile is not None and profile.completed_at is not None)
    if full_complete:
        status_key = "full_completed"
    elif essential["complete"]:
        status_key = "essential_completed"
    else:
        status_key = "essential_pending"
    return {
        "profile_status": status_key,
        "profile_status_label": PROFILE_STATUS_LABELS[status_key],
        "essential_complete": essential["complete"],
        "essential_percent": essential["percent"],
        "essential_missing": essential["missing"],
        "advanced_complete": full_complete,
        "verification_status": verification_summary(profile),
    }


async def _get_or_create_career_profile(db: AsyncSession, user: User) -> Profile:
    from app.api.routes.users import get_or_create_user_profile

    return await get_or_create_user_profile(user, db)


async def _replace_open_change(db: AsyncSession, profile: PlacementProfile, field: str) -> None:
    for row in (
        await db.execute(
            select(AcademicChangeRequest).where(
                AcademicChangeRequest.profile_id == profile.id,
                AcademicChangeRequest.field == field,
                AcademicChangeRequest.status == "pending",
            )
        )
    ).scalars():
        row.status = "cancelled"
        row.reason = "Replaced by a newer request."
        row.decided_at = utcnow()


async def cancel_change(db: AsyncSession, user: User, change_id) -> AcademicChangeRequest:
    row = await db.get(AcademicChangeRequest, change_id)
    if not row or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    if row.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "This request is already decided.")
    row.status = "cancelled"
    row.reason = "Cancelled by the student."
    row.decided_at = utcnow()
    await db.commit()
    return row


# ------------------------------------------------------------------ progress

def progress(user: User, profile: PlacementProfile, career: Optional[Profile], resume: Optional[Resume]) -> dict:
    """Placement profile percent from the fields that apply to this student only."""
    checks = [
        ("full_name", bool((user.full_name or "").strip())),
        ("phone", bool(profile.phone)),
        ("current_city", bool(profile.current_city)),
        ("degree", bool(profile.degree)),
        ("branch", bool(profile.branch)),
        ("graduation_year", profile.graduation_year is not None),
        ("cgpa", profile.cgpa is not None and bool(profile.cgpa_scale)),
        ("tenth_score", profile.tenth_score is not None and bool(profile.tenth_scale)),
        ("twelfth_route", bool(profile.twelfth_route)),
    ]
    if profile.twelfth_route == "12th":
        checks.append(("twelfth_score", profile.twelfth_score is not None and bool(profile.twelfth_scale)))
    elif profile.twelfth_route == "diploma":
        checks.append(("diploma_score", profile.diploma_score is not None and bool(profile.diploma_scale)))
    links = career and (career.github_url or career.linkedin_url or career.portfolio_url)
    prefs = profile.preferences or {}
    checks += [
        ("active_backlogs", profile.active_backlogs is not None),
        ("historical_backlogs", profile.historical_backlogs is not None),
        ("education_gap_months", profile.education_gap_months is not None),
        ("skills", bool(career and career.skills)),
        ("has_experience", profile.has_experience is not None),
        ("resume", resume is not None or profile.resume_imported_at is not None),
        ("links", bool(links)),
        ("placement_status", bool(profile.placement_status)),
        ("preferred_roles", bool(prefs.get("roles"))),
    ]
    done = sum(1 for _, ok in checks if ok)
    missing = [{"field": f, "label": LABELS[f], "step": FIELD_STEP[f]} for f, ok in checks if not ok]
    return {"percent": round(100 * done / len(checks)), "done": done, "total": len(checks), "missing": missing}


async def profile_state(db: AsyncSession, user: User) -> dict:
    """What the dashboard needs after every login."""
    from app.api.routes.users import calculate_profile_completion

    profile = await get_or_create(db, user)
    career = await _career_profile(db, user)
    placement = progress(user, profile, career, await _resume(db, user))
    status_info = profile_status_info(user, profile, placement)
    await db.commit()
    return {
        "career_percent": calculate_profile_completion(user, career) if career else 0,
        "placement_percent": placement["percent"],
        "missing": placement["missing"],
        "complete": not placement["missing"],
        "wizard_step": profile.wizard_step,
        "started": profile.wizard_step > 1 or profile.completed_at is not None,
        "essential": essential_progress(user, profile),
        **status_info,
    }


# ------------------------------------------------------------------ reviewers (admin or faculty of the college)

async def _rescreen(db: AsyncSession, user_id) -> None:
    """Open campus drives see profile changes at once (P4). Imported here to avoid an import loop."""
    from app.services.campus_drives import rescreen_student

    await db.flush()
    await rescreen_student(db, user_id)


async def reviewer_scope(db: AsyncSession, reviewer: User) -> Optional[list]:
    """None means every college (admin). A list limits faculty to their approved colleges."""
    if reviewer.role == UserRole.ADMIN:
        return None
    ids = await approved_faculty_institution_ids(db, reviewer)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only placement staff of a college can do this.")
    return ids


def _in_scope(scope: Optional[list], institution_id) -> bool:
    return scope is None or (institution_id is not None and institution_id in scope)


async def profile_for_reviewer(db: AsyncSession, reviewer: User, student_id) -> PlacementProfile:
    scope = await reviewer_scope(db, reviewer)
    row = (
        await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == student_id))
    ).scalar_one_or_none()
    if row:
        row.institution_id = await _approved_institution_id(db, row.user_id)
    # Same answer for "no profile" and "another college" so faculty cannot probe other colleges.
    if not row or not _in_scope(scope, row.institution_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found.")
    return row


async def verify_fields(db: AsyncSession, reviewer: User, student_id, fields: list) -> PlacementProfile:
    unknown = set(fields) - set(VERIFIABLE_FIELDS)
    if unknown or not fields:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose fields that can be verified.")
    profile = await profile_for_reviewer(db, reviewer, student_id)
    verification = dict(profile.verification or {})
    for field in fields:
        if getattr(profile, field) is None:
            raise HTTPException(status.HTTP_409_CONFLICT, f"{LABELS[field]} is empty, so it cannot be verified.")
        verification[field] = "verified"
    profile.verification = verification
    await _rescreen(db, profile.user_id)
    await db.commit()
    return profile


async def list_changes(db: AsyncSession, reviewer: User, statuses: list, limit: int, offset: int):
    scope = await reviewer_scope(db, reviewer)
    query = select(AcademicChangeRequest, User.full_name, User.email).join(
        User, User.id == AcademicChangeRequest.user_id
    )
    if statuses:
        query = query.where(AcademicChangeRequest.status.in_(statuses))
    if scope is not None:
        query = query.where(AcademicChangeRequest.institution_id.in_(scope))
    rows = (
        await db.execute(query.order_by(desc(AcademicChangeRequest.created_at)).limit(limit).offset(offset))
    ).all()
    return rows


async def decide_change(
    db: AsyncSession, reviewer: User, change_id, action: str, reason: Optional[str]
) -> AcademicChangeRequest:
    if action not in ("approve", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    scope = await reviewer_scope(db, reviewer)
    row = await db.get(AcademicChangeRequest, change_id)
    if not row or not _in_scope(scope, row.institution_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    if row.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "This request is already decided.")
    reason = (reason or "").strip() or None
    if action == "reject" and not reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the student will see.")
    profile = await db.get(PlacementProfile, row.profile_id)
    if action == "approve":
        check = {f: getattr(profile, f) for f in PROFILE_FIELDS}
        check[row.field] = _decode(row.new_value)
        _check_scores(check)
    # Claim the request so a second reviewer deciding at the same moment gets 409.
    claimed = await db.execute(
        update(AcademicChangeRequest)
        .where(AcademicChangeRequest.id == row.id, AcademicChangeRequest.status == "pending")
        .values(decided_by=reviewer.id)
        .execution_options(synchronize_session=False)
    )
    if claimed.rowcount != 1:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This request is already decided.")
    if action == "approve":
        value = _decode(row.new_value)
        setattr(profile, row.field, value)
        verification = dict(profile.verification or {})
        verification[row.field] = "verified"
        profile.verification = verification
    row.status = "approved" if action == "approve" else "rejected"
    row.reason = reason
    row.decided_by = reviewer.id
    row.decided_at = utcnow()
    label = LABELS.get(row.field, row.field)
    db.add(
        Notification(
            user_id=row.user_id,
            title=f"Your {label} change is {'approved' if action == 'approve' else 'not approved'}",
            message=reason or "Your placement profile now shows the new value.",
            type="SUCCESS" if action == "approve" else "WARNING",
            link_url="/placement-profile",
        )
    )
    if action == "approve":
        await _rescreen(db, row.user_id)
    await db.commit()
    return row


def change_read(row: AcademicChangeRequest) -> dict:
    return dict(
        id=row.id, field=row.field, label=LABELS.get(row.field, row.field), old_value=_decode(row.old_value),
        new_value=_decode(row.new_value), note=row.note, status=row.status, reason=row.reason,
        decided_at=row.decided_at, created_at=row.created_at,
    )


def profile_state_token(profile: Optional[PlacementProfile]) -> str:
    if profile is None:
        return "none:not_started:"
    states = profile.verification or {}
    ver = "verified" if any(v == "verified" for v in states.values()) else "self_reported"
    done = "finished" if profile.completed_at is not None else ("not_started" if profile.wizard_step <= 1 else "in_progress")
    stamp = profile.updated_at.isoformat() if profile.updated_at else ""
    return f"{ver}:{done}:{stamp}"


async def bulk_decide_profiles(
    db: AsyncSession,
    reviewer: User,
    action: str,
    items: list,
    attestation: bool = False,
    reason: Optional[str] = None,
) -> dict:
    from app.models.institution import MembershipEvent, StudentMembership
    from app.services.campus_drives import notify_once, rescreen_student

    if action not in ("approve", "return_for_correction", "reject"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown action.")
    scope = await reviewer_scope(db, reviewer)
    if action == "approve" and not attestation:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Confirm that academic details were reviewed before approving.")
    clean_reason = (reason or "").strip() or None
    if action in ("return_for_correction", "reject") and not clean_reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give a reason the student will see.")
    if not items or len(items) > 100:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Select between 1 and 100 students.")

    user_ids = [item["user_id"] for item in items]
    mem_query = select(StudentMembership).where(
        StudentMembership.user_id.in_(user_ids),
        StudentMembership.status == "approved",
    )
    if scope is not None:
        mem_query = mem_query.where(StudentMembership.institution_id.in_(scope))
    memberships = {m.user_id: m for m in (await db.execute(mem_query)).scalars()}

    profiles = {
        p.user_id: p
        for p in (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id.in_(user_ids)))).scalars()
    }
    users_by_id = {
        u.id: u
        for u in (await db.execute(select(User).where(User.id.in_(user_ids)))).scalars()
    }
    pending_changes = dict(
        (
            await db.execute(
                select(AcademicChangeRequest.user_id, func.count())
                .where(AcademicChangeRequest.user_id.in_(user_ids), AcademicChangeRequest.status == "pending")
                .group_by(AcademicChangeRequest.user_id)
            )
        ).all()
    )

    approved, skipped, failed, conflicting = [], [], [], []
    now = utcnow()
    for item in items:
        uid = item["user_id"]
        membership = memberships.get(uid)
        if not membership:
            failed.append({"user_id": str(uid), "reason": "Student is not linked to your college."})
            continue
        profile = profiles.get(uid)
        if not profile:
            skipped.append({"user_id": str(uid), "reason": "Placement profile has not been started."})
            continue
        expected = item.get("expected_state")
        if expected and expected != profile_state_token(profile):
            conflicting.append({"user_id": str(uid), "reason": "Profile changed since you loaded the list."})
            continue
        if action == "approve":
            if profile.completed_at is None:
                student = users_by_id.get(uid)
                if not student or not is_essential_complete(student, profile):
                    skipped.append({"user_id": str(uid), "reason": "Placement profile is incomplete."})
                    continue
            if pending_changes.get(uid, 0) > 0:
                conflicting.append({"user_id": str(uid), "reason": "Student has pending academic change requests."})
                continue
            verification = dict(profile.verification or {})
            changed_fields = []
            for field in VERIFIABLE_FIELDS:
                if getattr(profile, field) is not None and verification.get(field) != "verified":
                    verification[field] = "verified"
                    changed_fields.append(field)
            if not changed_fields:
                skipped.append({"user_id": str(uid), "reason": "No unverified fields left to approve."})
                continue
            profile.verification = verification
            await notify_once(
                db,
                uid,
                f"profile_bulk:{uid}:approved:{profile.updated_at.isoformat() if profile.updated_at else now.date().isoformat()}",
                "Your placement profile is verified",
                "Your placement officer verified your academic details.",
                "SUCCESS",
                "/placement-profile",
            )
            await db.flush()
            await rescreen_student(db, uid)
        else:
            profile.completed_at = None
            profile.wizard_step = 1
            verification = dict(profile.verification or {})
            for field in VERIFIABLE_FIELDS:
                if verification.get(field) == "pending":
                    verification[field] = "self_reported"
            profile.verification = verification
            await notify_once(
                db,
                uid,
                f"profile_bulk:{uid}:{action}:{now.isoformat()}",
                "Placement profile needs correction" if action == "return_for_correction" else "Placement profile not approved",
                clean_reason,
                "WARNING",
                "/placement-profile",
            )
        db.add(
            MembershipEvent(
                membership_kind="profile_bulk",
                membership_id=membership.id,
                user_id=uid,
                actor_id=reviewer.id,
                event=action,
                reason=clean_reason,
                details=json.dumps({"institution_id": str(membership.institution_id), "time": now.isoformat()}),
            )
        )
        approved.append({"user_id": str(uid)})

    await db.commit()
    return {"approved": approved, "skipped": skipped, "failed": failed, "conflicting": conflicting}
