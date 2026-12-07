import os
import time
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status, UploadFile, File
from fastapi.responses import Response
from sqlalchemy import select, desc, update
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.database import get_db
from app.core.http_headers import content_disposition
from app.core.profile_links import clean_social_profile_url
from app.models.resume import Resume
from app.models.user import User
from app.models.profile import Profile
from app.services.usage_events import record_usage
from app.models.project import Project
from app.models.job import Job
from app.schemas.resume import (
    ResumeRead,
    ResumeCreate,
    ResumeUpdate,
    ResumeListResponse,
)
from app.schemas.ats import AtsAnalysisRequest, AtsAnalysisResponse, ResumeExtractTextResponse
from app.api.dependencies.auth import get_current_active_user
from app.core.rate_limiter import ai_rate_limiter
from app.services import ats_history
from app.services.pdf_generator import generate_resume_pdf
from app.services.ats_analyzer import (
    analyze_ats,
    analyze_resume_health,
    extract_resume_text_from_dict,
    extract_text_from_resume_file,
)

router = APIRouter(prefix="/resumes", tags=["Resume Builder"])

AVAILABLE_TEMPLATES: List[Dict[str, Any]] = []
_TEMPLATES_CACHE_EXPIRES = 0.0
_TEMPLATES_CACHE_TTL = 60.0

DEFAULT_EXCLUDED_TEMPLATE_IDS = {
    "classic-tech",
    "modern-minimal",
    "research-academic",
    "compact-dense",
    "template-1",
    "template-2",
    "template-3",
}


@router.get("/templates", response_model=List[Dict[str, Any]])
async def list_templates(db: AsyncSession = Depends(get_db)):
    """
    Public catalogue of ATS resume templates.
    Returns exclusively templates added or uploaded by the administrator.
    """
    global _TEMPLATES_CACHE_EXPIRES
    now = time.time()
    if now < _TEMPLATES_CACHE_EXPIRES and AVAILABLE_TEMPLATES:
        return [
            t for t in AVAILABLE_TEMPLATES
            if t.get("is_active", True) and t.get("id") not in DEFAULT_EXCLUDED_TEMPLATE_IDS
        ]

    try:
        from pathlib import Path
        import json
        from app.models.stored_archive import StoredArchive

        loaded_data = None

        # Prioritize DB archive as single source of truth
        stmt = select(StoredArchive).where(StoredArchive.storage_key == "system/templates_catalog.json")
        archive = (await db.execute(stmt)).scalar_one_or_none()
        if archive and archive.content:
            parsed = json.loads(archive.content.decode("utf-8"))
            if isinstance(parsed, list):
                loaded_data = parsed

        if loaded_data is None:
            catalog_path = Path("uploads/templates/catalog.json")
            if catalog_path.exists():
                disk_data = json.loads(catalog_path.read_text(encoding="utf-8"))
                if isinstance(disk_data, list):
                    loaded_data = disk_data

        if loaded_data is not None:
            AVAILABLE_TEMPLATES.clear()
            AVAILABLE_TEMPLATES.extend(loaded_data)
            _TEMPLATES_CACHE_EXPIRES = now + _TEMPLATES_CACHE_TTL
    except Exception:
        pass

    return [
        t for t in AVAILABLE_TEMPLATES
        if t.get("is_active", True) and t.get("id") not in DEFAULT_EXCLUDED_TEMPLATE_IDS
    ]


@router.get("/templates/file/{storage_key:path}")
async def serve_template_file(
    storage_key: str,
    download: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """
    Public direct download and preview endpoint for uploaded resume templates.
    Only template uploads ("templates/..." or legacy flat keys) are served here;
    project source ZIPs ("<project>/...") and system files ("system/...") share
    the table and must not be reachable without the project's own access checks.
    """
    is_template_key = storage_key.startswith("templates/") or "/" not in storage_key
    if not is_template_key or ".." in storage_key:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Template file not found.",
        )
    from pathlib import Path
    from app.models.stored_archive import StoredArchive

    stmt = select(StoredArchive).where(StoredArchive.storage_key == storage_key)
    archive = (await db.execute(stmt)).scalar_one_or_none()

    content = None
    if archive:
        content = archive.content
    else:
        disk_path = Path("uploads/templates") / Path(storage_key).name
        if disk_path.exists():
            content = disk_path.read_bytes()

    if not content:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Template file not found.",
        )

    filename = Path(storage_key).name
    if "_" in filename:
        clean_filename = filename.split("_", 1)[1]
    else:
        clean_filename = filename

    ext = Path(clean_filename).suffix.lower()
    media_types = {
        ".pdf": "application/pdf",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".doc": "application/msword",
        ".zip": "application/zip",
        ".tex": "text/x-tex",
        ".odt": "application/vnd.oasis.opendocument.text",
        ".rtf": "application/rtf",
        ".txt": "text/plain",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
    }
    media_type = media_types.get(ext, "application/octet-stream")

    is_previewable = ext in {".pdf", ".png", ".jpg", ".jpeg"}
    disposition = "attachment" if download == "1" or not is_previewable else "inline"
    if download == "1":
        record_usage(db, "template_download", None, storage_key)
        await db.commit()

    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{clean_filename}"',
            "Cache-Control": "public, max-age=3600",
            "Content-Security-Policy": "frame-ancestors *",
            "Access-Control-Allow-Origin": "*",
        },
    )


@router.get("", response_model=ResumeListResponse)
async def list_resumes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    List all resumes belonging to the authenticated student.
    """
    stmt = (
        select(Resume)
        .where(Resume.user_id == current_user.id)
        .order_by(desc(Resume.is_primary), desc(Resume.updated_at))
    )
    result = await db.execute(stmt)
    resumes = result.scalars().all()
    return ResumeListResponse(
        items=[ResumeRead.model_validate(r) for r in resumes],
        total=len(resumes),
    )


@router.post("", response_model=ResumeRead, status_code=status.HTTP_201_CREATED)
async def create_resume(
    payload: ResumeCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Create a new resume. If is_primary is set, unsets primary on other user resumes.
    """
    if payload.is_primary:
        await db.execute(
            update(Resume)
            .where(Resume.user_id == current_user.id)
            .values(is_primary=False)
        )

    # If personal_info is empty, prepopulate from user basic fields
    personal_info = dict(payload.personal_info) if payload.personal_info else {}
    if not personal_info.get("full_name"):
        personal_info["full_name"] = current_user.full_name or "Alex Developer"
    if not personal_info.get("email"):
        personal_info["email"] = current_user.email

    resume = Resume(
        user_id=current_user.id,
        title=payload.title,
        template_id=payload.template_id,
        personal_info=personal_info,
        summary=payload.summary or "",
        education=payload.education,
        experience=payload.experience,
        projects=payload.projects,
        skills=payload.skills,
        certifications=payload.certifications,
        is_primary=payload.is_primary,
    )
    db.add(resume)
    await db.commit()
    await db.refresh(resume)
    return ResumeRead.model_validate(resume)


@router.post("/seed-from-profile", response_model=ResumeRead, status_code=status.HTTP_201_CREATED)
async def seed_resume_from_profile(
    template_id: str = Query("classic-tech", description="Selected template ID"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Auto-generate a new ATS resume pre-populated with user's profile info and project submissions.
    """
    # Load profile if available
    prof_stmt = select(Profile).where(Profile.user_id == current_user.id)
    profile = (await db.execute(prof_stmt)).scalars().first()

    # Load projects owned by user
    proj_stmt = (
        select(Project)
        .where(Project.owner_id == current_user.id)
        .order_by(desc(Project.created_at))
        .limit(3)
    )
    user_projects = (await db.execute(proj_stmt)).scalars().all()

    full_name = current_user.full_name or ""
    personal_info = {
        "full_name": full_name,
        "email": current_user.email,
        "phone": "",
        "location": "",
        "github": clean_social_profile_url(profile.github_url, "github") if profile else "",
        "linkedin": clean_social_profile_url(profile.linkedin_url, "linkedin") if profile else "",
        "portfolio": profile.portfolio_url if profile and profile.portfolio_url else "",
    }

    summary = profile.bio if profile and profile.bio else ""

    education = []
    if profile and (profile.university or profile.degree):
        education.append({
            "institution": profile.university or "",
            "degree": profile.degree or "",
            "location": "",
            "start_date": "",
            "end_date": str(profile.graduation_year) if profile.graduation_year else "",
            "gpa": "",
            "highlights": "",
        })

    experience = []

    projects = []
    if user_projects:
        for p in user_projects:
            projects.append({
                "name": p.title,
                "tech_stack": ", ".join(p.tech_stack) if isinstance(p.tech_stack, list) else str(p.tech_stack or ""),
                "link": p.github_url or p.live_demo_url or "",
                "bullets": [
                    p.short_description or "",
                ] if p.short_description else [""],
            })

    skills = profile.skills if profile and profile.skills else []
    certifications = []

    resume = Resume(
        user_id=current_user.id,
        title=f"{full_name or 'My'} ATS Resume",
        template_id=template_id,
        personal_info=personal_info,
        summary=summary,
        education=education,
        experience=experience,
        projects=projects,
        skills=skills,
        certifications=certifications,
        is_primary=True,
    )
    # Set existing resumes to not primary
    await db.execute(
        update(Resume)
        .where(Resume.user_id == current_user.id)
        .values(is_primary=False)
    )
    db.add(resume)
    await db.commit()
    await db.refresh(resume)
    return ResumeRead.model_validate(resume)


@router.get("/{resume_id}", response_model=ResumeRead)
async def get_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Fetch a single resume by UUID.
    """
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == current_user.id)
    resume = (await db.execute(stmt)).scalars().first()
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    return ResumeRead.model_validate(resume)


@router.put("/{resume_id}", response_model=ResumeRead)
async def update_resume(
    resume_id: uuid.UUID,
    payload: ResumeUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Update resume fields.
    """
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == current_user.id)
    resume = (await db.execute(stmt)).scalars().first()
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    update_data = payload.model_dump(exclude_unset=True)

    if update_data.get("is_primary") is True:
        await db.execute(
            update(Resume)
            .where(Resume.user_id == current_user.id)
            .values(is_primary=False)
        )

    for field, value in update_data.items():
        setattr(resume, field, value)

    await db.commit()
    await db.refresh(resume)
    return ResumeRead.model_validate(resume)


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Delete a resume.
    """
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == current_user.id)
    resume = (await db.execute(stmt)).scalars().first()
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    await db.delete(resume)
    await db.commit()
    return None


@router.post("/{resume_id}/duplicate", response_model=ResumeRead, status_code=status.HTTP_201_CREATED)
async def duplicate_resume(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Clone an existing resume into a new draft.
    """
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == current_user.id)
    source = (await db.execute(stmt)).scalars().first()
    if not source:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    cloned = Resume(
        user_id=current_user.id,
        title=f"{source.title} (Copy)",
        template_id=source.template_id,
        personal_info=dict(source.personal_info or {}),
        summary=source.summary,
        education=list(source.education or []),
        experience=list(source.experience or []),
        projects=list(source.projects or []),
        skills=list(source.skills or []),
        certifications=list(source.certifications or []),
        is_primary=False,
    )
    db.add(cloned)
    await db.commit()
    await db.refresh(cloned)
    return ResumeRead.model_validate(cloned)


@router.get("/{resume_id}/export-pdf")
async def export_resume_pdf(
    resume_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Render and export ATS-compliant PDF for the specified resume.
    """
    stmt = select(Resume).where(Resume.id == resume_id, Resume.user_id == current_user.id)
    resume = (await db.execute(stmt)).scalars().first()
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    resume_dict = {
        "title": resume.title,
        "template_id": resume.template_id,
        "personal_info": resume.personal_info or {},
        "summary": resume.summary or "",
        "education": resume.education or [],
        "experience": resume.experience or [],
        "projects": resume.projects or [],
        "skills": resume.skills or [],
        "certifications": resume.certifications or [],
    }

    try:
        pdf_bytes = generate_resume_pdf(resume_dict)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate ATS PDF: {str(exc)}",
        )

    # Clean filename
    full_name = (resume.personal_info or {}).get("full_name") or current_user.full_name or "Resume"
    safe_name = "".join(c for c in full_name if c.isalnum() or c in (" ", "_", "-")).strip().replace(" ", "_")
    filename = f"{safe_name}_ATS_Resume.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": content_disposition("attachment", filename),
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


@router.post("/preview-pdf")
async def preview_resume_pdf(
    payload: ResumeCreate,
    current_user: User = Depends(get_current_active_user),
):
    """
    Render live vector ATS PDF on the fly without saving to database.
    """
    resume_dict = payload.model_dump()
    try:
        pdf_bytes = generate_resume_pdf(resume_dict)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to render preview PDF: {str(exc)}",
        )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'inline; filename="Resume_Preview.pdf"',
        },
    )


@router.post(
    "/extract-text",
    response_model=ResumeExtractTextResponse,
    dependencies=[Depends(ai_rate_limiter)],
)
async def extract_resume_file_text(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_active_user),
):
    """
    Extracts text from an uploaded PDF or DOCX resume without storing the file permanently.
    Validates file format, magic bytes, size limits, and extractable content.
    """
    safe_filename = os.path.basename(file.filename or "resume")
    fname_lower = safe_filename.lower()

    if not (fname_lower.endswith(".pdf") or fname_lower.endswith(".docx")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Please upload a PDF (.pdf) or Word document (.docx).",
        )

    # 5 MB maximum file size limit; never buffer more than limit + 1 bytes.
    MAX_FILE_SIZE = 5 * 1024 * 1024
    content = await file.read(MAX_FILE_SIZE + 1)
    file_size = len(content)
    if file_size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds maximum allowed limit of 5 MB.",
        )
    if file_size < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty or corrupted.",
        )

    try:
        extracted = await run_in_threadpool(extract_text_from_resume_file, content, safe_filename)
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(ve))
    except RuntimeError as re:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(re))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to process uploaded resume: {str(exc)}",
        )

    clean_text = extracted.strip()
    words = clean_text.split()
    preview = clean_text[:350].strip() + ("..." if len(clean_text) > 350 else "")

    return ResumeExtractTextResponse(
        filename=safe_filename,
        file_size=file_size,
        extracted_text=clean_text,
        preview=preview,
        character_count=len(clean_text),
        word_count=len(words),
    )


@router.post(
    "/analyze-ats",
    response_model=AtsAnalysisResponse,
    dependencies=[Depends(ai_rate_limiter)],
)
async def analyze_resume_ats(
    payload: AtsAnalysisRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Two-mode ATS analyzer:
    1. 'health_check': Evaluates resume independently for quality, ATS readability, formatting, and completeness without requiring a job description.
    2. 'job_match': Compares candidate resume against target job description for keyword matching and role fit.
    """
    is_health_check = (payload.analysis_mode == "health_check")

    # 1. Resolve Resume Text
    resume_text = ""
    resume = None
    if payload.resume_id:
        stmt = select(Resume).where(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
        resume = (await db.execute(stmt)).scalars().first()
        if not resume:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specified resume was not found")
        resume_dict = {
            "title": resume.title,
            "personal_info": resume.personal_info or {},
            "summary": resume.summary or "",
            "education": resume.education or [],
            "experience": resume.experience or [],
            "projects": resume.projects or [],
            "skills": resume.skills or [],
            "certifications": resume.certifications or [],
        }
        resume_text = extract_resume_text_from_dict(resume_dict)
    elif payload.resume_text and payload.resume_text.strip():
        resume_text = payload.resume_text.strip()
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either 'resume_id' or non-empty 'resume_text' must be provided",
        )

    # 2. If Health Check mode, run standalone resume assessment
    if is_health_check:
        try:
            result = await analyze_resume_health(resume_text)
            score = result.get("overall_score") if isinstance(result, dict) else getattr(result, "overall_score", 0)

            # Ensure score is stored on user's resume
            if not resume:
                res_stmt = (
                    select(Resume)
                    .where(Resume.user_id == current_user.id)
                    .order_by(desc(Resume.is_primary), desc(Resume.updated_at))
                )
                resume = (await db.execute(res_stmt)).scalars().first()

            if not resume:
                title = (payload.resume_title or "").strip() or "Uploaded Resume"
                summary_text = (resume_text[:350].strip() + "...") if len(resume_text) > 350 else resume_text
                resume = Resume(
                    user_id=current_user.id,
                    title=title,
                    template_id="classic-tech",
                    is_primary=True,
                    summary=summary_text,
                    personal_info={
                        "full_name": current_user.full_name or "",
                        "email": current_user.email or "",
                    },
                    education=[],
                    experience=[],
                    projects=[],
                    skills=[],
                    certifications=[],
                )
                db.add(resume)
                await db.flush()

            if resume and score is not None:
                pi = dict(resume.personal_info or {})
                pi["latest_ats_score"] = int(score)
                pi["latest_ats_date"] = datetime.now(timezone.utc).isoformat()
                pi["latest_health_score"] = int(score)
                pi["latest_health_date"] = datetime.now(timezone.utc).isoformat()
                if payload.resume_title:
                    pi["uploaded_filename"] = payload.resume_title
                    if resume.title in {"Uploaded Resume", "Software Engineering Resume"} or not resume.title:
                        resume.title = payload.resume_title
                resume.personal_info = pi
                flag_modified(resume, "personal_info")
                await ats_history.record(
                    db,
                    user_id=current_user.id,
                    analysis_mode="health_check",
                    score=score,
                    result=AtsAnalysisResponse.model_validate(result).model_dump(mode="json", exclude={"resume_id"}),
                    resume_id=resume.id,
                    resume_title=payload.resume_title or resume.title,
                )
                await db.commit()
                from app.api.routes.users import invalidate_dashboard_summary_cache
                invalidate_dashboard_summary_cache(current_user.id)

            resp = AtsAnalysisResponse.model_validate(result)
            resp.resume_id = resume.id if resume else None
            return resp
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Resume health check error: {str(exc)}",
            )

    # 3. Resolve Job Description Text for Job Match Mode
    job_description = ""
    if payload.job_id:
        j_stmt = select(Job).where(Job.id == payload.job_id)
        job = (await db.execute(j_stmt)).scalars().first()
        if not job:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specified job was not found")
        skills_str = ", ".join(job.skills_required) if isinstance(job.skills_required, list) else str(job.skills_required or "")
        reqs_str = "\n".join(f"- {r}" for r in job.requirements) if isinstance(job.requirements, list) else str(job.requirements or "")
        resps_str = "\n".join(f"- {r}" for r in job.responsibilities) if isinstance(job.responsibilities, list) else str(job.responsibilities or "")
        job_description = (
            f"Title: {job.title}\n"
            f"Company: {job.company_name}\n"
            f"Domain: {job.domain}\n"
            f"Skills Required: {skills_str}\n\n"
            f"Overview:\n{job.description}\n\n"
            f"Responsibilities:\n{resps_str}\n\n"
            f"Requirements:\n{reqs_str}\n"
        )
    elif payload.job_description and payload.job_description.strip():
        job_description = payload.job_description.strip()
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either 'job_id' or non-empty 'job_description' must be provided",
        )

    # 4. Perform AI / NLP Job Match Analysis
    try:
        result = await analyze_ats(resume_text, job_description)
        score = result.get("overall_score") if isinstance(result, dict) else getattr(result, "overall_score", 0)

        # Ensure score is stored on user's resume
        if not resume:
            res_stmt = (
                select(Resume)
                .where(Resume.user_id == current_user.id)
                .order_by(desc(Resume.is_primary), desc(Resume.updated_at))
            )
            resume = (await db.execute(res_stmt)).scalars().first()

        if not resume:
            title = (payload.resume_title or "").strip() or "Uploaded Resume"
            summary_text = (resume_text[:350].strip() + "...") if len(resume_text) > 350 else resume_text
            resume = Resume(
                user_id=current_user.id,
                title=title,
                template_id="classic-tech",
                is_primary=True,
                summary=summary_text,
                personal_info={
                    "full_name": current_user.full_name or "",
                    "email": current_user.email or "",
                },
                education=[],
                experience=[],
                projects=[],
                skills=[],
                certifications=[],
            )
            db.add(resume)
            await db.flush()

        if resume and score is not None:
            pi = dict(resume.personal_info or {})
            pi["latest_ats_score"] = int(score)
            pi["latest_ats_date"] = datetime.now(timezone.utc).isoformat()
            if payload.resume_title:
                pi["uploaded_filename"] = payload.resume_title
                if resume.title in {"Uploaded Resume", "Software Engineering Resume"} or not resume.title:
                    resume.title = payload.resume_title
            resume.personal_info = pi
            flag_modified(resume, "personal_info")
            await ats_history.record(
                db,
                user_id=current_user.id,
                analysis_mode="job_match",
                score=score,
                result=AtsAnalysisResponse.model_validate(result).model_dump(mode="json", exclude={"resume_id"}),
                resume_id=resume.id,
                resume_title=payload.resume_title or resume.title,
                job_text=job_description,
            )
            await db.commit()
            from app.api.routes.users import invalidate_dashboard_summary_cache
            invalidate_dashboard_summary_cache(current_user.id)

        resp = AtsAnalysisResponse.model_validate(result)
        resp.resume_id = resume.id if resume else None
        return resp
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"ATS analysis error: {str(exc)}",
        )
