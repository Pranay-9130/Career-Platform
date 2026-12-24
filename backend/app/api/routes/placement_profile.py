"""Placement profile wizard for students and review routes for placement staff (AspirePath 2.0, P2)."""
from datetime import datetime
from typing import Any, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.database import get_db
from app.core.profile_links import clean_social_profile_url, normalize_profile_url
from app.models.institution import Institution
from app.models.placement_profile import VERIFIABLE_FIELDS, PlacementProfile
from app.models.user import User
from app.models.resume import Resume
from app.services import placement_profile as placement
from app.services import placement_resume
from app.api.routes.resumes import extract_resume_file_text, ai_rate_limiter

router = APIRouter(prefix="/placement-profile", tags=["Placement profile"])
campus_router = APIRouter(prefix="/campus", tags=["Campus review"])


class ChangeRead(BaseModel):
    id: UUID
    field: str
    label: str
    old_value: Any = None
    new_value: Any = None
    note: Optional[str] = None
    status: str
    reason: Optional[str] = None
    decided_at: Optional[datetime] = None
    created_at: datetime


class StepInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    values: dict = Field(default_factory=dict)
    note: Optional[str] = Field(None, max_length=1000)


class ResumeImportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    values: dict = Field(default_factory=dict)
    preview_token: str = Field(..., max_length=2000)


class EssentialInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    values: dict = Field(default_factory=dict)
    submit: bool = False
    note: Optional[str] = Field(None, max_length=1000)


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["approve", "reject"]
    reason: Optional[str] = Field(None, max_length=1000)


class VerifyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fields: List[str] = Field(..., min_length=1, max_length=len(VERIFIABLE_FIELDS))


class ReviewerChange(ChangeRead):
    user_id: UUID
    user_name: str
    user_email: str


async def _profile_out(
    db: AsyncSession,
    user: User,
    profile: PlacementProfile,
    requested=None,
    apply_prefill: bool = True,
) -> dict:
    career = await placement._career_profile(db, user)
    resume = await placement._resume(db, user)
    institution = await db.get(Institution, profile.institution_id) if profile.institution_id else None
    membership, link_institution, roster = await placement.student_membership_context(db, user)
    prefill_overrides, prefilled_from = placement.prefill_values(user, profile, career, roster, membership)
    progress = placement.progress(user, profile, career, resume)
    essential = placement.essential_progress(user, profile)
    status_info = placement.profile_status_info(user, profile, progress)
    changes = await placement.open_changes(db, profile)
    from app.api.routes.users import calculate_profile_completion

    values = {
        "full_name": user.full_name,
        **{f: getattr(profile, f) for f in sorted(placement.PROFILE_FIELDS)},
        "preferences": profile.preferences or {},
        "skills": list(career.skills or []) if career else [],
        "github_url": clean_social_profile_url(career.github_url, "github") if career else None,
        "linkedin_url": clean_social_profile_url(career.linkedin_url, "linkedin") if career else None,
        "portfolio_url": normalize_profile_url(career.portfolio_url) if career else None,
    }
    if apply_prefill:
        for field, suggested in prefill_overrides.items():
            if values.get(field) in (None, ""):
                values[field] = suggested

    return {
        "values": values,
        "email": user.email,
        "roll_number": membership.roll_number if membership else None,
        "college": {"id": str(institution.id), "name": institution.name} if institution else None,
        "college_link": placement.college_link_read(membership, link_institution),
        "prefilled_from": prefilled_from,
        "verification": profile.verification or {},
        "wizard_step": profile.wizard_step,
        "completed_at": profile.completed_at,
        "resume": placement.resume_summary(resume),
        "resume_imported_at": profile.resume_imported_at,
        "progress": progress,
        "essential": essential,
        **status_info,
        "career_percent": calculate_profile_completion(user, career) if career else 0,
        "pending_changes": [placement.change_read(c) for c in changes],
        "requested": requested or [],
        "steps": [{"step": n, "name": placement.STEP_NAMES[n]} for n in range(1, placement.TOTAL_STEPS + 1)],
    }


@router.get("/me")
async def my_placement_profile(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    profile = await placement.get_or_create(db, user)
    await db.commit()
    return await _profile_out(db, user, profile)


@router.get("/me/state")
async def my_profile_state(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    return await placement.profile_state(db, user)


async def _resume_preview(db, user, suggestions):
    profile = await placement.get_or_create(db, user)
    existing, _ = await placement_resume.existing_values(db, user, profile)
    values = placement_resume.available_suggestions(suggestions, existing, profile.verification or {})
    if "cgpa" in values and "cgpa_scale" not in values and not existing.get("cgpa_scale"):
        values["cgpa_scale"] = ""
    await db.commit()
    return {"values": values, "retained": sorted(set(suggestions) - set(values)),
            "preview_token": placement_resume.preview_token(user) if suggestions else None}


@router.post("/me/resume-preview/upload", dependencies=[Depends(ai_rate_limiter)])
async def preview_uploaded_resume(file: UploadFile = File(...), user: User = Depends(get_current_active_user),
                                  db: AsyncSession = Depends(get_db)):
    extracted = await extract_resume_file_text(file, user)
    suggestions = await run_in_threadpool(placement_resume.extract_text_suggestions, extracted.extracted_text)
    return await _resume_preview(db, user, suggestions)


@router.post("/me/resume-preview/saved/{resume_id}")
async def preview_saved_resume(resume_id: UUID, user: User = Depends(get_current_active_user),
                               db: AsyncSession = Depends(get_db)):
    resume = (await db.execute(select(Resume).where(Resume.id == resume_id, Resume.user_id == user.id))).scalar_one_or_none()
    if resume is None:
        raise HTTPException(404, "Resume not found.")
    return await _resume_preview(db, user, placement_resume.extract_saved_suggestions(resume))


@router.post("/me/resume-import")
async def import_reviewed_resume(body: ResumeImportInput, user: User = Depends(get_current_active_user),
                                 db: AsyncSession = Depends(get_db)):
    placement_resume.check_preview(body.preview_token, user)
    profile, imported = await placement_resume.apply_reviewed(db, user, body.values)
    from app.api.routes.users import invalidate_dashboard_summary_cache

    invalidate_dashboard_summary_cache(user.id)
    return {**await _profile_out(db, user, profile), "imported_fields": imported}


@router.put("/me/essential")
async def save_essential_profile(
    body: EssentialInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    result = await placement.save_essential(db, user, body.values, body.submit, body.note)
    from app.api.routes.users import invalidate_dashboard_summary_cache

    invalidate_dashboard_summary_cache(user.id)
    profile = await placement.get_or_create(db, user)
    await db.commit()
    return await _profile_out(db, user, profile, result["requested"])


@router.put("/me/steps/{step}")
async def save_step(
    step: int, body: StepInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    result = await placement.save_step(db, user, step, body.values, body.note)
    from app.api.routes.users import invalidate_dashboard_summary_cache

    invalidate_dashboard_summary_cache(user.id)
    profile = await placement.get_or_create(db, user)
    await db.commit()
    return await _profile_out(db, user, profile, result["requested"])


@router.delete("/me/changes/{change_id}", response_model=ChangeRead)
async def cancel_change(
    change_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    return ChangeRead(**placement.change_read(await placement.cancel_change(db, user, change_id)))


# ------------------------------------------------------------------ placement staff and admins

@campus_router.get("/academic-changes", response_model=List[ReviewerChange])
async def list_academic_changes(
    status_filter: Optional[str] = Query("pending", alias="status"),
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
    reviewer: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db),
):
    statuses = [s for s in (status_filter or "").split(",") if s]
    rows = await placement.list_changes(db, reviewer, statuses, limit, offset)
    return [
        ReviewerChange(**placement.change_read(row), user_id=row.user_id, user_name=name or "", user_email=email)
        for row, name, email in rows
    ]


@campus_router.post("/academic-changes/{change_id}/decision", response_model=ChangeRead)
async def decide_academic_change(
    change_id: UUID, body: DecisionInput, reviewer: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await placement.decide_change(db, reviewer, change_id, body.action, body.reason)
    return ChangeRead(**placement.change_read(row))


@campus_router.get("/students/{student_id}/placement-profile")
async def student_placement_profile(
    student_id: UUID, reviewer: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    profile = await placement.profile_for_reviewer(db, reviewer, student_id)
    student = await db.get(User, student_id)
    if not student:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found.")
    await db.commit()
    return await _profile_out(db, student, profile, apply_prefill=False)


@campus_router.post("/students/{student_id}/verify")
async def verify_student_fields(
    student_id: UUID, body: VerifyInput = Body(...), reviewer: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await placement.verify_fields(db, reviewer, student_id, body.fields)
    return {"verification": profile.verification}


class BulkProfileItem(BaseModel):
    user_id: UUID
    expected_state: Optional[str] = None


class BulkProfileDecision(BaseModel):
    action: Literal["approve", "return_for_correction", "reject"]
    attestation: bool = False
    reason: Optional[str] = Field(None, max_length=500)
    items: List[BulkProfileItem] = Field(..., min_length=1, max_length=100)


@campus_router.post("/students/bulk-decision")
async def bulk_decide_student_profiles(
    body: BulkProfileDecision,
    reviewer: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await placement.bulk_decide_profiles(
        db, reviewer, body.action, [i.model_dump() for i in body.items], body.attestation, body.reason
    )
