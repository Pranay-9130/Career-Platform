import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status, UploadFile, File, Response, Form
from sqlalchemy import select, func, desc, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from pathlib import Path
import re
import json

from app.core.database import get_db
from app.models.project import Project
from app.models.user import User, UserRole
from app.models.profile import Profile
from app.models.job import Job
from app.models.notification import Notification
from app.models.stored_archive import StoredArchive
from app.models.usage_event import UsageEvent
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.project_report import ProjectReport
from app.schemas.project import ProjectDetailRead
from app.schemas.job import JobRead, JobCreate, JobUpdate
from app.schemas.admin import (
    ProjectModerationAction,
    AdminStats,
    StudentAdminRead,
    ResumeTemplateCreate,
    ResumeTemplateUpdate,
)
from app.api.dependencies.auth import require_role, get_current_active_user
from app.api.routes.projects import _map_project_to_detail_read
from app.services.resume_template_library import seed_library
from app.services.admin_audit import audit_admin_writes
from app.services.email_service import EmailService
from app.services.email_templates import load_templates
from app.api.routes.resumes import AVAILABLE_TEMPLATES

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/admin",
    tags=["Admin Moderation"],
    dependencies=[Depends(audit_admin_writes, scope="function")],
)

# Only projects waiting on a reviewer can be approved, rejected or sent back.
MODERATABLE_STATUSES = ("Submitted", "Under Review", "Changes Requested")


@router.get("/ai-status", dependencies=[Depends(require_role(UserRole.ADMIN))])
async def get_ai_status():
    """Gemini key, model, queue and cache health. Keys are shown by position only."""
    from app.services.gemini_client import get_gemini_client

    return get_gemini_client().status()


@router.get(
    "/stats",
    response_model=AdminStats,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def get_admin_stats(db: AsyncSession = Depends(get_db)):
    """
    Platform totals for the admin dashboard. Each number counts one clear thing:
    total_students counts students and contributors (as before); the breakdown fields split them.
    """
    since = datetime.now(timezone.utc) - timedelta(days=30)
    role_count = lambda *roles: select(func.count(User.id)).where(User.role.in_(list(roles))).scalar_subquery()  # noqa: E731
    complete_profile = (
        select(func.count(Profile.id))
        .where(
            func.coalesce(func.trim(Profile.headline), "") != "",
            func.coalesce(func.trim(Profile.university), "") != "",
            Profile.graduation_year.is_not(None),
        )
        .scalar_subquery()
    )
    stats_stmt = select(
        select(func.count(Project.id)).where(Project.status == "Submitted").scalar_subquery(),
        select(func.count(Project.id)).where(Project.status == "Published").scalar_subquery(),
        role_count(UserRole.STUDENT, UserRole.CONTRIBUTOR),
        select(func.count(Job.id)).scalar_subquery(),
        select(func.count(ProjectReport.id)).where(ProjectReport.status == "open").scalar_subquery(),
        select(func.count(User.id)).scalar_subquery(),
        role_count(UserRole.STUDENT),
        role_count(UserRole.CONTRIBUTOR),
        role_count(UserRole.ADMIN),
        select(func.count(User.id)).where(User.is_active.is_(True)).scalar_subquery(),
        select(func.count(User.id)).where(User.is_verified.is_(True)).scalar_subquery(),
        complete_profile,
        select(func.count(func.distinct(AuthSession.user_id))).where(AuthSession.created_at >= since).scalar_subquery(),
        select(func.count(AtsAnalysis.id)).scalar_subquery(),
    )
    row = (await db.execute(stats_stmt)).one()

    return AdminStats(
        pending_submissions=row[0] or 0,
        published_projects=row[1] or 0,
        total_students=row[2] or 0,
        total_jobs=row[3] or 0,
        flagged_reports=row[4] or 0,
        total_users=row[5] or 0,
        students_only=row[6] or 0,
        contributors=row[7] or 0,
        admins=row[8] or 0,
        active_accounts=row[9] or 0,
        verified_accounts=row[10] or 0,
        completed_profiles=row[11] or 0,
        active_last_30_days=row[12] or 0,
        ats_scans=row[13] or 0,
    )


# =========================================================================
# PROJECT SUBMISSIONS MODERATION
# =========================================================================

@router.get(
    "/projects/queue",
    response_model=List[ProjectDetailRead],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def get_moderation_queue(
    status_filter: Optional[str] = Query("Submitted", description="Status filter (Submitted, Changes Requested, Rejected, All)"),
    limit: int = Query(50, ge=1, le=100, description="Maximum number of projects to return"),
    db: AsyncSession = Depends(get_db),
):
    """
    Retrieve list of projects for admin moderation.
    """
    conditions = []
    if status_filter and status_filter.strip().lower() != "all":
        conditions.append(Project.status == status_filter.strip())

    stmt = (
        select(Project)
        .options(
            selectinload(Project.owner).joinedload(User.profile),
            selectinload(Project.screenshots_list),
        )
        .where(*conditions)
        .order_by(desc(Project.created_at))
        .limit(limit)
    )
    result = await db.execute(stmt)
    projects = result.scalars().all()

    return [_map_project_to_detail_read(p, is_bookmarked=False) for p in projects]


@router.post(
    "/projects/{identifier}/moderate",
    response_model=ProjectDetailRead,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def moderate_project(
    identifier: str,
    payload: ProjectModerationAction,
    db: AsyncSession = Depends(get_db),
):
    """
    Moderate a student project submission:
    - 'approve': Publishes project & sends confirmation email to student.
    - 'reject': Rejects submission, adds reviewer feedback notes, & emails student.
    - 'request_changes': Requests revisions with feedback notes & emails student.
    """
    project = None
    try:
        project_uuid = uuid.UUID(identifier)
        stmt = (
            select(Project)
            .options(
                selectinload(Project.owner).selectinload(User.profile),
                selectinload(Project.screenshots_list),
            )
            .where(Project.id == project_uuid)
        )
        project = (await db.execute(stmt)).scalar_one_or_none()
    except ValueError:
        pass

    if not project:
        stmt = (
            select(Project)
            .options(
                selectinload(Project.owner).selectinload(User.profile),
                selectinload(Project.screenshots_list),
            )
            .where(Project.slug == identifier)
        )
        project = (await db.execute(stmt)).scalar_one_or_none()

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Project '{identifier}' was not found.",
        )

    if project.status not in MODERATABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Project is '{project.status}' and is not awaiting review.",
        )

    action = payload.action.lower()
    notif_title = ""
    notif_msg = ""
    notif_type = "INFO"

    if action == "approve":
        project.status = "Published"
        project.published_at = datetime.now(timezone.utc)
        project.reviewer_notes = payload.reviewer_notes or "Project approved for public showcase."
        notif_title = f"Project Approved: {project.title}"
        notif_msg = f"Congratulations! Your project '{project.title}' has been approved and published to the public showcase."
        notif_type = "SUCCESS"
    elif action == "reject":
        project.status = "Rejected"
        project.reviewer_notes = payload.reviewer_notes or "Project submission rejected by moderation."
        notif_title = f"Project Submission Rejected: {project.title}"
        notif_msg = f"Your project '{project.title}' was rejected by moderators. Feedback: {project.reviewer_notes}"
        notif_type = "WARNING"
    elif action == "request_changes":
        project.status = "Changes Requested"
        project.reviewer_notes = (
            payload.reviewer_notes or "Please review feedback notes and update your project."
        )
        notif_title = f"Changes Requested: {project.title}"
        notif_msg = f"Revisions requested for '{project.title}'. Feedback: {project.reviewer_notes}"
        notif_type = "MODERATION"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid moderation action: '{payload.action}'",
        )

    # In-app notification
    if project.owner_id and notif_title:
        notif = Notification(
            user_id=project.owner_id,
            title=notif_title,
            message=notif_msg,
            type=notif_type,
            link_url=f"/projects/{project.slug}",
            is_read=False,
        )
        db.add(notif)

    await db.commit()
    await db.refresh(project)

    # Re-fetch with eager loaded relationships
    q = (
        select(Project)
        .options(
            selectinload(Project.owner).selectinload(User.profile),
            selectinload(Project.screenshots_list),
        )
        .where(Project.id == project.id)
    )
    refreshed = (await db.execute(q)).scalar_one()

    # Dispatch email notification to student with feedback notes
    if refreshed.owner and refreshed.owner.email:
        try:
            await EmailService.send_project_moderation_email(
                to_email=refreshed.owner.email,
                student_name=refreshed.owner.full_name or "Student",
                project_title=refreshed.title,
                action=action,
                reviewer_notes=refreshed.reviewer_notes or "",
                template=(await load_templates(db)).for_action(action),
            )
        except Exception:
            logger.warning("Moderation email for project %s failed", refreshed.id, exc_info=True)

    return _map_project_to_detail_read(refreshed, is_bookmarked=False)


@router.delete(
    "/projects/{identifier}",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def delete_project_as_admin(
    identifier: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Permanently delete a project submission from the platform.
    Restricted to administrators.
    """
    project = None
    try:
        project_uuid = uuid.UUID(identifier)
        stmt = select(Project).where(Project.id == project_uuid)
        project = (await db.execute(stmt)).scalar_one_or_none()
    except ValueError:
        pass

    if not project:
        stmt = select(Project).where(Project.slug == identifier)
        project = (await db.execute(stmt)).scalar_one_or_none()

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Project '{identifier}' was not found.",
        )

    title = project.title
    await db.delete(project)
    await db.commit()

    return {"message": f"Project '{title}' has been permanently deleted."}


@router.post(
    "/projects/clear-all",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def clear_all_projects_as_admin(
    db: AsyncSession = Depends(get_db),
):
    """
    Permanently delete all project submissions from the platform.
    Restricted to administrators.
    """
    stmt = select(Project)
    projects = (await db.execute(stmt)).scalars().all()
    count = len(projects)
    for p in projects:
        await db.delete(p)
    await db.commit()

    return {"message": f"All {count} projects have been deleted."}


# =========================================================================
# JOB MANAGEMENT (Add, Edit, Publish, Unpublish, Delete)
# =========================================================================

@router.get(
    "/jobs",
    response_model=List[JobRead],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def get_admin_jobs(
    search: Optional[str] = Query(None, description="Search term for title or company"),
    status: Optional[str] = Query("all", description="Filter by active status: 'all', 'active', 'inactive'"),
    db: AsyncSession = Depends(get_db),
):
    """
    List all jobs including draft and inactive/unpublished opportunities for admin oversight.
    """
    conditions = []
    if status == "active":
        conditions.append(Job.is_active.is_(True))
    elif status == "inactive":
        conditions.append(Job.is_active.is_(False))

    if search and search.strip():
        term = f"%{search.strip()}%"
        conditions.append(
            or_(
                Job.title.ilike(term),
                Job.company_name.ilike(term),
                Job.domain.ilike(term),
            )
        )

    stmt = select(Job).where(*conditions).order_by(desc(Job.created_at))
    result = await db.execute(stmt)
    jobs = result.scalars().all()
    return [JobRead.model_validate(j) for j in jobs]


@router.post(
    "/jobs",
    response_model=JobRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def create_admin_job(payload: JobCreate, db: AsyncSession = Depends(get_db)):
    """
    Create a new job posting with full requirements, responsibilities, and metadata.
    """
    new_job = Job(
        title=payload.title,
        company_name=payload.company_name,
        company_logo_url=payload.company_logo_url,
        company_website=payload.company_website,
        domain=payload.domain,
        job_type=payload.job_type,
        work_mode=payload.work_mode,
        location=payload.location,
        stipend_or_salary=payload.stipend_or_salary,
        experience_level=payload.experience_level,
        skills_required=payload.skills_required or [],
        description=payload.description,
        responsibilities=payload.responsibilities or [],
        requirements=payload.requirements or [],
        apply_url=payload.apply_url,
        application_method=payload.application_method or "INTERNAL",
        application_url=payload.application_url,
        recruiter_email=payload.recruiter_email,
        application_instructions=payload.application_instructions,
        is_active=payload.is_active,
        is_featured=payload.is_featured,
        application_start_date=payload.application_start_date,
        deadline=payload.deadline,
        eligible_batches=payload.eligible_batches or [],
        candidate_type=payload.candidate_type,
        eligible_qualifications=payload.eligible_qualifications or [],
        experience_requirements=payload.experience_requirements,
    )
    db.add(new_job)
    await db.commit()
    await db.refresh(new_job)
    return JobRead.model_validate(new_job)


@router.put(
    "/jobs/{identifier}",
    response_model=JobRead,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def update_admin_job(
    identifier: str,
    payload: JobUpdate,
    db: AsyncSession = Depends(get_db),
):
    """
    Edit and update an existing job posting.
    """
    try:
        job_uuid = uuid.UUID(identifier)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Invalid job identifier: '{identifier}'",
        )

    stmt = select(Job).where(Job.id == job_uuid)
    job = (await db.execute(stmt)).scalar_one_or_none()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job '{identifier}' not found.",
        )

    update_dict = payload.model_dump(exclude_unset=True)
    for field, val in update_dict.items():
        setattr(job, field, val)

    await db.commit()
    await db.refresh(job)
    return JobRead.model_validate(job)


@router.patch(
    "/jobs/{identifier}/toggle-status",
    response_model=JobRead,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def toggle_job_status(identifier: str, db: AsyncSession = Depends(get_db)):
    """
    Toggle job active status between published (active) and unpublished (inactive).
    """
    try:
        job_uuid = uuid.UUID(identifier)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Invalid job identifier: '{identifier}'",
        )

    stmt = select(Job).where(Job.id == job_uuid)
    job = (await db.execute(stmt)).scalar_one_or_none()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job '{identifier}' not found.",
        )

    job.is_active = not job.is_active
    await db.commit()
    await db.refresh(job)
    return JobRead.model_validate(job)


@router.delete(
    "/jobs/{identifier}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def delete_admin_job(identifier: str, db: AsyncSession = Depends(get_db)):
    """
    Permanently delete a job posting.
    """
    try:
        job_uuid = uuid.UUID(identifier)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Invalid job identifier: '{identifier}'",
        )

    stmt = select(Job).where(Job.id == job_uuid)
    job = (await db.execute(stmt)).scalar_one_or_none()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job '{identifier}' not found.",
        )

    await db.delete(job)
    await db.commit()
    return None


# =========================================================================
# STUDENTS DIRECTORY (View & Inspect registered students)
# =========================================================================

@router.get(
    "/students",
    response_model=List[StudentAdminRead],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def get_admin_students(
    search: Optional[str] = Query(None, max_length=100, description="Search by name, email, or university"),
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """
    List registered student profiles with their submission count and academic details.
    Read-only: students without a profile are listed with empty academic fields.
    """
    stmt = (
        select(User)
        .outerjoin(Profile, Profile.user_id == User.id)
        .options(selectinload(User.profile))
        .where(User.role.in_([UserRole.STUDENT, UserRole.CONTRIBUTOR]))
    )

    if search and search.strip():
        term = search.strip().lower()
        stmt = stmt.where(or_(
            func.lower(User.full_name).contains(term, autoescape=True),
            func.lower(User.email).contains(term, autoescape=True),
            func.lower(Profile.university).contains(term, autoescape=True),
        ))

    stmt = stmt.order_by(desc(User.created_at), User.id).offset(offset).limit(limit)
    result = await db.execute(stmt)
    users = result.scalars().all()

    # Fetch project counts per user
    user_ids = [u.id for u in users]
    proj_counts: Dict[uuid.UUID, int] = {}
    if user_ids:
        count_stmt = (
            select(Project.owner_id, func.count(Project.id))
            .where(Project.owner_id.in_(user_ids))
            .group_by(Project.owner_id)
        )
        count_res = await db.execute(count_stmt)
        for row in count_res.all():
            proj_counts[row[0]] = row[1]

    items = []
    for u in users:
        prof = u.profile
        items.append(
            StudentAdminRead(
                id=u.id,
                email=u.email,
                full_name=u.full_name or "Student",
                headline=u.headline or (prof.headline if prof else None),
                university=prof.university if prof else None,
                degree=prof.degree if prof else None,
                graduation_year=prof.graduation_year if prof else None,
                skills=prof.skills if (prof and prof.skills) else [],
                username=prof.username if prof else None,
                is_verified=u.is_verified,
                is_active=u.is_active,
                created_at=u.created_at,
                projects_count=proj_counts.get(u.id, 0),
            )
        )

    return items


# =========================================================================
# RESUME TEMPLATES MANAGEMENT (Add, List, Delete)
# =========================================================================

CATALOG_STORAGE_KEY = "system/templates_catalog.json"
CATALOG_DISK_PATH = Path("uploads/templates/catalog.json")


async def persist_templates_catalog(db: AsyncSession, owner_id: Any = None):
    try:
        data_bytes = json.dumps(AVAILABLE_TEMPLATES, indent=2).encode("utf-8")
        CATALOG_DISK_PATH.parent.mkdir(parents=True, exist_ok=True)
        CATALOG_DISK_PATH.write_bytes(data_bytes)

        if owner_id:
            stmt = select(StoredArchive).where(StoredArchive.storage_key == CATALOG_STORAGE_KEY)
            archive = (await db.execute(stmt)).scalar_one_or_none()
            if archive:
                archive.content = data_bytes
            else:
                db.add(StoredArchive(
                    storage_key=CATALOG_STORAGE_KEY,
                    owner_id=owner_id,
                    content=data_bytes
                ))
            await db.commit()
    except Exception:
        logger.warning("Could not save the template catalog", exc_info=True)


DEFAULT_EXCLUDED_TEMPLATE_IDS = {
    "classic-tech",
    "modern-minimal",
    "research-academic",
    "compact-dense",
    "template-1",
    "template-2",
    "template-3",
}


async def ensure_templates_catalog_loaded(db: AsyncSession):
    try:
        loaded_data = None
        # Prioritize DB archive as single source of truth
        stmt = select(StoredArchive).where(StoredArchive.storage_key == CATALOG_STORAGE_KEY)
        archive = (await db.execute(stmt)).scalar_one_or_none()
        if archive and archive.content:
            parsed = json.loads(archive.content.decode("utf-8"))
            if isinstance(parsed, list):
                loaded_data = parsed

        if loaded_data is None and CATALOG_DISK_PATH.exists():
            disk_data = json.loads(CATALOG_DISK_PATH.read_text(encoding="utf-8"))
            if isinstance(disk_data, list):
                loaded_data = disk_data

        if loaded_data is not None:
            AVAILABLE_TEMPLATES.clear()
            AVAILABLE_TEMPLATES.extend([
                t for t in loaded_data
                if t.get("id") not in DEFAULT_EXCLUDED_TEMPLATE_IDS
            ])
    except Exception:
        logger.warning("Could not load the saved template catalog", exc_info=True)


@router.get(
    "/templates",
    response_model=List[Dict[str, Any]],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def get_admin_templates(db: AsyncSession = Depends(get_db)):
    """
    Retrieve all ATS resume templates in the catalog for administration.
    """
    await ensure_templates_catalog_loaded(db)
    downloads = dict((await db.execute(
        select(UsageEvent.subject, func.count(UsageEvent.id))
        .where(UsageEvent.kind == "template_download")
        .group_by(UsageEvent.subject)
    )).all())
    templates = []
    for template in AVAILABLE_TEMPLATES:
        if template.get("id") in DEFAULT_EXCLUDED_TEMPLATE_IDS:
            continue
        keys = {_template_file_key(template.get(field)) for field in ("download_url", "docx_download_url")} - {None}
        # A copy, so the shared catalog never stores the counts.
        templates.append({**template, "download_count": sum(downloads.get(key, 0) for key in keys)})
    return templates


TEMPLATE_FILE_PREFIX = "/api/resumes/templates/file/"


def _template_file_key(url: Any) -> Optional[str]:
    """The stored file key behind a template download link, as the download counter records it."""
    if isinstance(url, str) and url.startswith(TEMPLATE_FILE_PREFIX):
        return url[len(TEMPLATE_FILE_PREFIX):].split("?", 1)[0] or None
    return None


@router.post(
    "/templates",
    response_model=Dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def create_resume_template(
    payload: ResumeTemplateCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Add a new ATS-compatible resume template to the platform catalog.
    """
    await ensure_templates_catalog_loaded(db)
    # Generate ID if not provided
    template_id = payload.id
    if not template_id or not template_id.strip():
        slug = re.sub(r"[^a-zA-Z0-9]+", "-", payload.name.lower()).strip("-")
        template_id = slug or "custom-template"

    # Ensure unique ID
    candidate_id = template_id
    counter = 1
    while any(t.get("id", "").lower() == candidate_id.lower() for t in AVAILABLE_TEMPLATES):
        candidate_id = f"{template_id}-{counter}"
        counter += 1

    new_template = payload.model_dump()
    new_template["id"] = candidate_id
    new_template["is_custom"] = True
    new_template["is_active"] = payload.is_active if payload.is_active is not None else True
    AVAILABLE_TEMPLATES.insert(0, new_template)
    await persist_templates_catalog(db, current_user.id)
    return new_template


@router.put(
    "/templates/{template_id}",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def update_resume_template(
    template_id: str,
    payload: ResumeTemplateUpdate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Update an existing template's title, description, badge, preview or download link.
    Persists changes to the database catalog.
    """
    await ensure_templates_catalog_loaded(db)
    for t in AVAILABLE_TEMPLATES:
        if t["id"] == template_id:
            update_data = payload.model_dump(exclude_unset=True)
            for k, v in update_data.items():
                if v is not None:
                    t[k] = v
            await persist_templates_catalog(db, current_user.id)
            return t

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Template '{template_id}' was not found.",
    )


@router.patch(
    "/templates/{template_id}/toggle-status",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def toggle_resume_template_status(
    template_id: str,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Toggle a template between Active (visible to candidates) and Inactive (hidden draft).
    """
    await ensure_templates_catalog_loaded(db)
    for t in AVAILABLE_TEMPLATES:
        if t["id"] == template_id:
            t["is_active"] = not t.get("is_active", True)
            await persist_templates_catalog(db, current_user.id)
            return {"id": t["id"], "is_active": t["is_active"], "message": "Status updated successfully."}

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Template '{template_id}' was not found.",
    )


@router.delete(
    "/templates/{template_id}",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def delete_resume_template(
    template_id: str,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Remove a template from the platform catalog.
    """
    await ensure_templates_catalog_loaded(db)
    found_idx = None
    for idx, t in enumerate(AVAILABLE_TEMPLATES):
        if t.get("id") == template_id:
            found_idx = idx
            break

    if found_idx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template '{template_id}' was not found.",
        )

    removed = AVAILABLE_TEMPLATES.pop(found_idx)
    await persist_templates_catalog(db, current_user.id)
    return {"message": f"Template '{template_id}' removed successfully.", "removed": removed}


@router.post(
    "/templates/seed-defaults",
    response_model=List[Dict[str, Any]],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def seed_default_templates(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Reload the catalog and add any of the six built-in library templates that are missing.
    Templates already in the catalog, and admin edits to them, are kept.
    """
    await ensure_templates_catalog_loaded(db)
    added, _ = await seed_library(db, current_user.id, AVAILABLE_TEMPLATES)
    await db.commit()
    if added:
        await persist_templates_catalog(db, current_user.id)
    return AVAILABLE_TEMPLATES


@router.post(
    "/templates/clear-all",
    response_model=Dict[str, str],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def clear_all_templates(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Clear all templates from the catalog so the admin can add their own from scratch.
    """
    AVAILABLE_TEMPLATES.clear()
    await persist_templates_catalog(db, current_user.id)
    return {"message": "All templates cleared. Catalog is now empty."}


MAX_TEMPLATE_FILE_SIZE = 25 * 1024 * 1024  # 25 MB
ALLOWED_TEMPLATE_EXTENSIONS = {
    ".pdf", ".docx", ".doc", ".zip", ".tex", ".odt", ".rtf", ".txt", ".png", ".jpg", ".jpeg"
}


@router.post(
    "/templates/upload-file",
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def upload_template_file(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Direct upload for resume template files (PDF, Word DOCX, ZIP, LaTeX, etc.).
    Persists durable database record and provides direct candidate download URL.
    """
    raw_filename = file.filename or "template.pdf"
    ext = Path(raw_filename).suffix.lower()
    if ext not in ALLOWED_TEMPLATE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_TEMPLATE_EXTENSIONS))}",
        )

    content = await file.read(MAX_TEMPLATE_FILE_SIZE + 1)
    if len(content) > MAX_TEMPLATE_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds maximum allowed size of 25MB.",
        )
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(raw_filename).name)
    storage_key = f"templates/{uuid.uuid4().hex[:12]}_{safe_name}"

    # 1. Save in database (survives container teardown and ephemeral disks)
    stored = StoredArchive(
        storage_key=storage_key,
        owner_id=current_user.id,
        content=content,
    )
    db.add(stored)
    await db.commit()

    # 2. Also cache to local disk if available
    try:
        disk_dir = Path("uploads/templates")
        disk_dir.mkdir(parents=True, exist_ok=True)
        (disk_dir / Path(storage_key).name).write_bytes(content)
    except Exception:
        logger.warning("Could not cache the template file on disk", exc_info=True)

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

    return {
        "download_url": f"/api/resumes/templates/file/{storage_key}",
        "filename": raw_filename,
        "size_bytes": len(content),
        "media_type": media_type,
    }


@router.post(
    "/templates/direct-upload",
    response_model=Dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)
async def direct_upload_template(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    badge: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    1-Click direct template upload: Takes a resume template file (PDF, Word DOCX, image, etc.),
    automatically derives clean title, description, and badge, stores the file, and immediately publishes
    it to the candidate catalog. No tedious manual entry required!
    """
    await ensure_templates_catalog_loaded(db)

    raw_filename = file.filename or "template.pdf"
    ext = Path(raw_filename).suffix.lower()
    if ext not in ALLOWED_TEMPLATE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_TEMPLATE_EXTENSIONS))}",
        )

    content = await file.read(MAX_TEMPLATE_FILE_SIZE + 1)
    if len(content) > MAX_TEMPLATE_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds maximum allowed size of 25MB.",
        )
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(raw_filename).name)
    storage_key = f"templates/{uuid.uuid4().hex[:12]}_{safe_name}"

    # 1. Save in database (survives container teardown and ephemeral disks)
    stored = StoredArchive(
        storage_key=storage_key,
        owner_id=current_user.id,
        content=content,
    )
    db.add(stored)
    await db.commit()

    # 2. Also cache to local disk
    try:
        disk_dir = Path("uploads/templates")
        disk_dir.mkdir(parents=True, exist_ok=True)
        (disk_dir / Path(storage_key).name).write_bytes(content)
    except Exception:
        logger.warning("Could not cache the template file on disk", exc_info=True)

    # 3. Derive clean title and attributes
    raw_stem = Path(raw_filename).stem
    auto_name = re.sub(r"[-_.]+", " ", raw_stem).strip().title()
    template_name = title.strip() if title and title.strip() else (auto_name or "Resume Template")

    fmt_label = ext.upper().replace(".", "")
    template_badge = badge.strip() if badge and badge.strip() else ("ATS-Friendly" if ext in {".pdf", ".docx"} else "Professional")
    template_desc = description.strip() if description and description.strip() else f"Ready-to-use {fmt_label} resume template format for download and customization."

    download_url = f"/api/resumes/templates/file/{storage_key}"
    preview_image_url = download_url if ext in {".png", ".jpg", ".jpeg"} else ""

    slug_base = re.sub(r"[^a-zA-Z0-9]+", "-", template_name.lower()).strip("-") or "template"
    candidate_id = slug_base
    counter = 1
    while any(t.get("id", "").lower() == candidate_id.lower() for t in AVAILABLE_TEMPLATES):
        candidate_id = f"{slug_base}-{counter}"
        counter += 1

    new_template = {
        "id": candidate_id,
        "name": template_name,
        "badge": template_badge,
        "description": template_desc,
        "tagline": f"Clean {fmt_label} template format ready for instant candidate download.",
        "ats_score": "98/100",
        "best_for": "Students, Developers, Technical Professionals",
        "preview_accent": "#F97316",
        "preview_image_url": preview_image_url,
        "download_url": download_url,
        "uploaded_file_name": raw_filename,
        "file_type": ext,
        "is_active": True,
        "is_custom": True,
    }

    # Prepend so the newly uploaded template appears at the top of candidate portal
    AVAILABLE_TEMPLATES.insert(0, new_template)
    await persist_templates_catalog(db, current_user.id)

    return new_template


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
