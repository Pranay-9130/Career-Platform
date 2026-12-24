"""Conservative, local resume extraction for a student-reviewed placement profile."""
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import HTTPException
from sqlalchemy import select

from app.core.profile_links import normalize_profile_url
from app.core.config import settings
from app.core.security import decode_token
from app.models.placement_profile import VERIFIABLE_FIELDS, PlacementProfile
from app.models.resume import Resume
from app.models.user import User
from app.services import placement_profile as placement
from app.services.academic_names import DEGREES, branch_from_degree, degree_key, standard_branch, standard_degree

DETAIL_FIELDS = ("education", "projects", "internships", "experience", "certifications")
FIELDS = {
    "full_name", "phone", "current_city", "degree", "branch", "graduation_year", "cgpa", "cgpa_scale",
    "skills", "has_experience", "github_url", "linkedin_url", "portfolio_url", "resume_details",
}
SECTION_HEADINGS = {
    "education": "education", "academic qualifications": "education", "academics": "education",
    "projects": "projects", "academic projects": "projects", "personal projects": "projects", "project": "projects",
    "internships": "internships", "internship": "internships", "internship experience": "internships", "experience": "experience",
    "work experience": "experience", "professional experience": "experience",
    "certifications": "certifications", "certification": "certifications", "certificates": "certifications", "licenses and certifications": "certifications",
    "skills": "skills", "technical skills": "skills", "technologies": "skills",
    "summary": "other", "professional summary": "other", "objective": "other", "achievements": "other",
    "interests": "other", "languages": "other", "references": "other", "awards": "other",
}


def preview_token(user: User) -> str:
    return jwt.encode({"sub": str(user.id), "type": "placement_resume_preview",
                       "exp": datetime.now(timezone.utc) + timedelta(minutes=30)},
                      settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def check_preview(token: str, user: User) -> None:
    payload = decode_token(token, "placement_resume_preview")
    if not payload or payload.get("sub") != str(user.id):
        raise HTTPException(422, "This resume review has expired. Extract your resume again.")


def _text(value, limit=500):
    return ("" if value is None else str(value)).strip()[:limit]


def _unique(items, limit=20, length=500):
    result = []
    for item in items:
        item = _text(item, length)
        if item and item.casefold() not in {v.casefold() for v in result}:
            result.append(item)
        if len(result) == limit:
            break
    return result


def _score(text: str) -> dict:
    # A GPA alone says nothing about its denominator. Require an explicit scale.
    found = re.findall(r"(?i)\b(?:CGPA|GPA)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:/|out of)\s*(10|5|4)\b", text)
    if not found:
        found = re.findall(r"(?i)^\s*(\d+(?:\.\d+)?)\s*(?:/|out of)\s*(10|5|4)\s*$", text)
    pairs = {(float(score), scale) for score, scale in found if float(score) <= int(scale)}
    if len(pairs) == 1:
        score, scale = pairs.pop()
        return {"cgpa": score, "cgpa_scale": scale}
    if not found:
        numbers = {float(value) for value in re.findall(r"(?i)\b(?:CGPA|GPA)\s*[:=]?\s*(\d+(?:\.\d+)?)\b", text)}
        if len(numbers) == 1 and 0 <= next(iter(numbers)) <= 100:
            return {"cgpa": numbers.pop()}
    return {}


def _degree(text: str) -> dict:
    if degree_key(text) not in DEGREES:
        return {}
    result = {"degree": standard_degree(text)}
    branch = branch_from_degree(text)
    if branch:
        result["branch"] = standard_branch(branch)
    return result


def _link(value, field):
    return normalize_profile_url(value, None if field == "portfolio_url" else field.split("_")[0])


def _phone(value):
    value = re.sub(r"[()]", "", _text(value, 40)).strip()
    return value if re.fullmatch(r"\+?[\d -]{7,20}", value) and 7 <= sum(c.isdigit() for c in value) <= 15 else None


def extract_text_suggestions(text: str) -> dict:
    sections: dict[str, list[str]] = {key: [] for key in (*DETAIL_FIELDS, "skills", "header", "other")}
    section = "header"
    for raw in text[:100_000].splitlines():
        line = raw.strip().lstrip("•●▪ ").strip()
        if not line:
            continue
        heading, _, tail = line.partition(":")
        key = SECTION_HEADINGS.get(heading.strip().casefold())
        if key:
            section = key
            if tail.strip():
                sections[section].append(tail.strip())
        else:
            sections[section].append(line)

    result: dict[str, Any] = {}
    header = "\n".join(sections["header"][:15])
    for label, field in (("name", "full_name"), ("location|city", "current_city"), ("phone|mobile|contact", "phone")):
        match = re.search(rf"(?im)^(?:{label})\s*:\s*([^\n|]+)", header)
        if match:
            value = _phone(match[1]) if field == "phone" else _text(match[1], 120)
            if value:
                result[field] = value
    if "phone" not in result:
        phones = {_phone(m) for m in re.findall(r"(?<!\w)(?:\+\d{1,3}[- ]?)?\d{3,5}[- ]?\d{5,8}(?!\w)", header)} - {None}
        if len(phones) == 1:
            result["phone"] = next(iter(phones))
    for field, pattern in (("github_url", r"(?:https?://)?(?:www\.)?github\.com/[\w.-]+"),
                           ("linkedin_url", r"(?:https?://)?(?:www\.)?linkedin\.com/in/[\w%-]+"),
                           ("portfolio_url", r"(?im)(?<=portfolio:)\s*(?:https?://)[^\s|]+")):
        match = re.search(pattern, header, re.I)
        if match and (url := _link(match[0].strip().rstrip(".,;"), field)):
            result[field] = url

    education = sections["education"]
    candidates = [_degree(part.strip()) for line in education for part in re.split(r"\s*[|,;]\s*|\s+[-–—]\s+", line)]
    candidates = [item for item in candidates if item]
    # Don't pick a degree, graduation year, or GPA from competing academic records.
    if len(candidates) == 1:
        result.update(candidates[0])
        branch = re.search(r"(?im)^\s*(?:branch|major|specialization)\s*:\s*([^\n|]+)", "\n".join(education))
        if branch and "branch" not in result:
            result["branch"] = standard_branch(_text(branch[1], 120))
        years = set(re.findall(r"(?i)\b(?:graduation(?: year)?|expected(?: graduation)?|grad)\s*[:=]?\s*(20[0-4]\d)\b", "\n".join(education)))
        if len(years) == 1:
            result["graduation_year"] = int(years.pop())
        result.update(_score("\n".join(education)))
    skills = _unique((part.strip() for line in sections["skills"] for part in re.split(r"[,;|•]", line.split(":", 1)[-1])), 50, 60)
    if skills:
        result["skills"] = skills
    details = {key: _unique(sections[key]) for key in DETAIL_FIELDS if sections[key]}
    if details:
        result["resume_details"] = details
    if details.get("internships") or details.get("experience"):
        result["has_experience"] = True
    return result


def extract_saved_suggestions(resume: Resume) -> dict:
    result = {}
    personal = resume.personal_info or {}
    for source, field in (("full_name", "full_name"), ("phone", "phone"), ("location", "current_city"),
                          ("github", "github_url"), ("linkedin", "linkedin_url"), ("portfolio", "portfolio_url")):
        value = personal.get(source)
        if field.endswith("_url"):
            value = _link(value, field) if value else None
        elif field == "phone":
            value = _phone(value)
        else:
            value = _text(value, 120)
        if value:
            result[field] = value
    education = [item for item in (resume.education or []) if isinstance(item, dict)]
    degrees = [(item, _degree(_text(item.get("degree"), 100))) for item in education]
    degrees = [(item, degree) for item, degree in degrees if degree]
    if len(degrees) == 1:
        item, degree = degrees[0]
        result.update(degree)
        year = re.search(r"\b(20[0-4]\d)\b", _text(item.get("end_date")))
        if year:
            result["graduation_year"] = int(year[1])
        result.update(_score("GPA: " + _text(item.get("gpa"))))
    from app.services.skill_categorizer import categorize_skills
    skills = _unique((item for _, items in categorize_skills(resume.skills or []) for item in items), 50, 60)
    if skills:
        result["skills"] = skills
    details = {}
    fields = {"education": ("degree", "institution", "end_date", "gpa"), "projects": ("name", "tech_stack", "link"),
              "internships": ("role", "company", "start_date", "end_date"), "experience": ("role", "company", "start_date", "end_date"),
              "certifications": ("name", "issuer", "date", "link")}
    for key, keys in fields.items():
        entries = [" · ".join(_text(item.get(k)) for k in keys if item.get(k)) for item in (getattr(resume, key) or []) if isinstance(item, dict)]
        if entries := _unique(entries):
            details[key] = entries
    if details:
        result["resume_details"] = details
    if details.get("internships") or details.get("experience"):
        result["has_experience"] = True
    return result


async def existing_values(db, user, profile):
    career = await placement._career_profile(db, user)
    membership, _, roster = await placement.student_membership_context(db, user)
    prefills, _ = placement.prefill_values(user, profile, career, roster, membership)
    values = {field: getattr(profile, field, None) for field in FIELDS}
    values.update({"full_name": user.full_name, **{field: getattr(career, field, None) for field in ("skills", "github_url", "linkedin_url", "portfolio_url")}})
    for field, value in prefills.items():
        if values.get(field) in (None, ""):
            values[field] = value
    return values, career


def available_suggestions(suggestions, existing, verification):
    kept = {}
    for field, value in suggestions.items():
        if field not in FIELDS or verification.get(field) in ("verified", "pending"):
            continue
        current = existing.get(field)
        if field == "skills":
            additions = [skill for skill in value if skill.casefold() not in {str(v).casefold() for v in (current or [])}][:max(0, 50 - len(current or []))]
            if additions:
                kept[field] = additions
        elif field == "resume_details":
            new = {key: [item for item in items if item.casefold() not in {v.casefold() for v in (current or {}).get(key, [])}][:max(0, 20 - len((current or {}).get(key, [])))] for key, items in value.items()}
            if any(new.values()):
                kept[field] = {key: items for key, items in new.items() if items}
        elif current in (None, ""):
            kept[field] = value
    # Never combine a newly detected GPA with a different existing denominator (or vice versa).
    if any(key in suggestions for key in ("cgpa", "cgpa_scale")):
        for key, other in (("cgpa", "cgpa_scale"), ("cgpa_scale", "cgpa")):
            if key in kept and other not in kept and existing.get(other) != suggestions.get(other):
                kept.pop(key)
    return kept


async def apply_reviewed(db, user: User, values: dict):
    extra = set(values) - FIELDS
    if extra:
        raise HTTPException(422, "Unsupported resume profile field.")
    cleaned = placement._clean_fields(values)
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    await db.execute(select(PlacementProfile.id).where(PlacementProfile.user_id == user.id).with_for_update())
    profile = await placement.get_or_create(db, user)
    existing, career = await existing_values(db, user, profile)
    allowed = available_suggestions(cleaned, existing, profile.verification or {})
    allowed = {key: value for key, value in allowed.items() if value not in (None, "", [], {})}
    merged = {key: getattr(profile, key) for key in placement.PROFILE_FIELDS}
    merged.update({k: v for k, v in allowed.items() if k in placement.PROFILE_FIELDS})
    placement._check_scores(merged)
    verification = dict(profile.verification or {})
    for field, value in allowed.items():
        if field == "full_name":
            user.full_name = value
        elif field in ("skills", "github_url", "linkedin_url", "portfolio_url"):
            career = career or await placement._get_or_create_career_profile(db, user)
            if field == "skills":
                career.skills = _unique([*(career.skills or []), *value], 50, 60)
            else:
                url = _link(value, field)
                if not url:
                    raise HTTPException(422, "Enter a valid professional link.")
                setattr(career, field, url)
        elif field == "resume_details":
            details = dict(profile.resume_details or {})
            for key, items in value.items():
                details[key] = _unique([*details.get(key, []), *items])
            profile.resume_details = details
        else:
            setattr(profile, field, value)
            if field in VERIFIABLE_FIELDS:
                verification[field] = "self_reported"
    profile.verification = verification
    if profile.resume_imported_at is None:
        profile.resume_imported_at = placement.utcnow()
    if allowed:
        profile.wizard_step = max(profile.wizard_step or 1, 2)
    await placement._rescreen(db, user.id)
    await db.commit()
    return profile, sorted(allowed)
