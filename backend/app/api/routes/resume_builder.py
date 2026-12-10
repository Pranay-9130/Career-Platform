"""
Student resume builder API.

Works on the same resumes table as /resumes, so the ATS analyzer can read any
resume saved here by id. Every query is scoped to the signed in user, and
another user's resume id always answers 404.
"""
import uuid
from typing import Any, Dict, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy import desc, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.services.platform_settings import check_resume_format
from app.services.usage_events import record_usage
from app.api.dependencies.auth import get_current_active_user
from app.core.database import get_db
from app.core.http_headers import content_disposition
from app.core.profile_links import clean_social_profile_url
from app.models.profile import Profile
from app.models.project import Project
from app.models.resume import Resume
from app.models.user import User
from app.schemas.resume_builder import (
    MAX_RESUMES_PER_USER,
    ImportedProject,
    ResumeBuilderCreate,
    ResumeBuilderList,
    ResumeBuilderRead,
    ResumeBuilderSummary,
    ResumeBuilderUpdate,
    ResumeImportData,
)
from app.services.resume_render import (
    SERVER_PERSONAL_KEYS,
    coerce_document,
    render_docx,
    render_pdf,
    resolve_template,
    safe_filename,
)

router = APIRouter(prefix="/resume-builder", tags=["Resume Builder"])

CONTENT_FIELDS = (
    "summary",
    "education",
    "experience",
    "internships",
    "projects",
    "skills",
    "certifications",
    "achievements",
    "section_order",
)


def _ats_score(resume: Resume):
    score = (resume.personal_info or {}).get("latest_ats_score")
    try:
        return int(score) if score is not None else None
    except (TypeError, ValueError):
        return None


def _to_read(resume: Resume) -> ResumeBuilderRead:
    doc = coerce_document({
        "personal_info": resume.personal_info,
        "summary": resume.summary,
        "education": resume.education,
        "experience": resume.experience,
        "internships": resume.internships,
        "projects": resume.projects,
        "skills": resume.skills,
        "certifications": resume.certifications,
        "achievements": resume.achievements,
        "section_order": resume.section_order,
        "template_id": resume.template_id,
    })
    ats_date = (resume.personal_info or {}).get("latest_ats_date")
    return ResumeBuilderRead(
        id=resume.id,
        title=resume.title,
        is_primary=bool(resume.is_primary),
        latest_ats_score=_ats_score(resume),
        latest_ats_date=str(ats_date) if ats_date else None,
        created_at=resume.created_at,
        updated_at=resume.updated_at,
        **doc,
    )


def _to_summary(resume: Resume) -> ResumeBuilderSummary:
    return ResumeBuilderSummary(
        id=resume.id,
        title=resume.title,
        template_id=resolve_template(resume.template_id),
        is_primary=bool(resume.is_primary),
        latest_ats_score=_ats_score(resume),
        created_at=resume.created_at,
        updated_at=resume.updated_at,
    )


async def _get_owned(db: AsyncSession, resume_id: uuid.UUID, user: User) -> Resume:
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == user.id)
    resume = (await db.execute(stmt)).scalars().first()
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    return resume


async def _count_owned(db: AsyncSession, user: User) -> int:
    stmt = select(func.count()).select_from(Resume).where(Resume.user_id == user.id)
    return int((await db.execute(stmt)).scalar() or 0)


async def _ensure_capacity(db: AsyncSession, user: User) -> int:
    count = await _count_owned(db, user)
    if count >= MAX_RESUMES_PER_USER:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You can keep up to {MAX_RESUMES_PER_USER} resumes. Delete one to add another.",
        )
    return count


def _apply(resume: Resume, payload: ResumeBuilderUpdate) -> None:
    data = payload.model_dump(exclude_unset=True)
    if "title" in data:
        resume.title = data["title"]
    if "template_id" in data:
        resume.template_id = resolve_template(data["template_id"])
    if "personal_info" in data:
        merged = dict(data["personal_info"])
        existing = resume.personal_info or {}
        for key in SERVER_PERSONAL_KEYS:
            if key in existing:
                merged[key] = existing[key]
        resume.personal_info = merged
    for field in CONTENT_FIELDS:
        if field in data:
            value = data[field]
            setattr(resume, field, value if value is not None else ([] if field != "summary" else ""))


@router.get("/resumes", response_model=ResumeBuilderList)
async def list_builder_resumes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    stmt = (
        select(Resume)
        .where(Resume.user_id == current_user.id)
        .order_by(desc(Resume.updated_at))
        .limit(MAX_RESUMES_PER_USER * 2)
    )
    rows = (await db.execute(stmt)).scalars().all()
    return ResumeBuilderList(items=[_to_summary(r) for r in rows], total=len(rows))


@router.post("/resumes", response_model=ResumeBuilderRead, status_code=status.HTTP_201_CREATED)
async def create_builder_resume(
    payload: ResumeBuilderCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    existing = await _ensure_capacity(db, current_user)
    await check_resume_format(db, resolve_template(payload.template_id))
    resume = Resume(
        user_id=current_user.id,
        title=payload.title,
        template_id=resolve_template(payload.template_id),
        personal_info={},
        summary="",
        education=[],
        experience=[],
        internships=[],
        projects=[],
        skills=[],
        certifications=[],
        achievements=[],
        section_order=None,
        is_primary=existing == 0,
    )
    _apply(resume, payload)
    if "personal_info" not in payload.model_fields_set:
        resume.personal_info = {
            "full_name": current_user.full_name or "",
            "email": current_user.email or "",
        }
    db.add(resume)
    await db.commit()
    await db.refresh(resume)
    return _to_read(resume)


@router.get("/import", response_model=ResumeImportData)
async def import_from_profile(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Profile details and the student's own projects, shaped for the editor."""
    profile = (await db.execute(select(Profile).where(Profile.user_id == current_user.id))).scalars().first()
    projects = (
        await db.execute(
            select(Project)
            .where(Project.owner_id == current_user.id)
            .order_by(desc(Project.created_at))
            .limit(20)
        )
    ).scalars().all()

    personal_info: Dict[str, Any] = {
        "full_name": current_user.full_name or "",
        "email": current_user.email or "",
        "headline": (profile.headline or "") if profile else "",
        "linkedin": (clean_social_profile_url(profile.linkedin_url, "linkedin") or "") if profile else "",
        "github": (clean_social_profile_url(profile.github_url, "github") or "") if profile else "",
        "portfolio": (profile.portfolio_url or "") if profile else "",
    }
    education = []
    if profile and (profile.university or profile.degree):
        education.append({
            "institution": profile.university or "",
            "degree": profile.degree or "",
            "end_date": str(profile.graduation_year) if profile.graduation_year else "",
        })

    imported = []
    for p in projects:
        stack = p.tech_stack if isinstance(p.tech_stack, list) else [p.tech_stack] if p.tech_stack else []
        bullets = [(p.short_description or "").strip()]
        features = p.features if isinstance(p.features, list) else []
        bullets.extend(str(f).strip() for f in features[:3])
        imported.append(ImportedProject(
            id=p.id,
            name=(p.title or "")[:200],
            tech_stack=", ".join(str(s).strip() for s in stack if str(s).strip())[:300],
            link=(p.github_url or p.live_demo_url or "")[:300],
            bullets=[b[:500] for b in bullets if b][:12],
            status=p.status or "",
        ))

    skills = profile.skills if profile and isinstance(profile.skills, list) else []
    return ResumeImportData(
        personal_info=personal_info,
        summary=((profile.bio or "") if profile else "")[:3000],
        education=education,
        skills=[str(s).strip()[:60] for s in skills if str(s).strip()][:100],
        projects=imported,
    )


@router.get("/resumes/{resume_id}", response_model=ResumeBuilderRead)
async def get_builder_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return _to_read(await _get_owned(db, resume_id, current_user))


@router.put("/resumes/{resume_id}", response_model=ResumeBuilderRead)
async def update_builder_resume(
    resume_id: uuid.UUID,
    payload: ResumeBuilderUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    resume = await _get_owned(db, resume_id, current_user)
    if payload.template_id is not None and resolve_template(payload.template_id) != resume.template_id:
        await check_resume_format(db, resolve_template(payload.template_id))
    _apply(resume, payload)
    await db.commit()
    await db.refresh(resume)
    return _to_read(resume)


@router.delete("/resumes/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_builder_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    resume = await _get_owned(db, resume_id, current_user)
    was_primary = bool(resume.is_primary)
    await db.delete(resume)
    await db.flush()
    if was_primary:
        # Keep one primary resume so the ATS analyzer and dashboard have a default.
        next_stmt = (
            select(Resume.id)
            .where(Resume.user_id == current_user.id)
            .order_by(desc(Resume.updated_at))
            .limit(1)
        )
        next_id = (await db.execute(next_stmt)).scalar()
        if next_id:
            await db.execute(update(Resume).where(Resume.id == next_id).values(is_primary=True))
    await db.commit()
    return None


@router.post("/resumes/{resume_id}/duplicate", response_model=ResumeBuilderRead,
             status_code=status.HTTP_201_CREATED)
async def duplicate_builder_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    source = await _get_owned(db, resume_id, current_user)
    await _ensure_capacity(db, current_user)
    personal = {k: v for k, v in (source.personal_info or {}).items() if k not in SERVER_PERSONAL_KEYS}
    copy_title = f"{source.title} (copy)"
    clone = Resume(
        user_id=current_user.id,
        title=copy_title[:120],
        template_id=resolve_template(source.template_id),
        personal_info=personal,
        summary=source.summary or "",
        education=list(source.education or []),
        experience=list(source.experience or []),
        internships=list(source.internships or []),
        projects=list(source.projects or []),
        skills=list(source.skills or []) if isinstance(source.skills, list) else [],
        certifications=list(source.certifications or []),
        achievements=list(source.achievements or []),
        section_order=list(source.section_order) if isinstance(source.section_order, list) else None,
        is_primary=False,
    )
    db.add(clone)
    await db.commit()
    await db.refresh(clone)
    return _to_read(clone)


@router.get("/resumes/{resume_id}/export")
async def export_builder_resume(
    resume_id: uuid.UUID,
    format: Literal["pdf", "docx"] = Query("pdf"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    resume = await _get_owned(db, resume_id, current_user)
    data = _to_read(resume).model_dump()
    renderer = render_pdf if format == "pdf" else render_docx
    try:
        content = await run_in_threadpool(renderer, data)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not create the file. Please try again.",
        )
    # Counted per format for the admin settings page; no user is stored.
    record_usage(db, "resume_export", None, f"{resolve_template(resume.template_id)}/{format}")
    await db.commit()
    media_type = (
        "application/pdf"
        if format == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    name = data["personal_info"].get("full_name") or resume.title or current_user.full_name or "Resume"
    filename = safe_filename(name, format)
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": content_disposition("attachment", filename),
            "Access-Control-Expose-Headers": "Content-Disposition",
            "Cache-Control": "no-store",
        },
    )
