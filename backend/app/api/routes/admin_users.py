"""Admin user management: list, filter, view activity, enable or disable, change role, export."""
import csv
import io
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.config import settings
from app.core.database import get_db
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.career_discovery import StudentCareerDiscovery
from app.models.job_application import JobApplication
from app.models.profile import Profile
from app.models.project import Project
from app.models.resume import Resume
from app.models.skill_intelligence import StudentSkill, StudentTargetRole
from app.models.usage_event import UsageEvent
from app.models.user import User, UserRole
from app.services.admin_audit import audit_admin_writes

StatusFilter = Literal["active", "disabled", "all"]
EXPORT_LIMIT = 5000


class AdminUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    is_verified: bool
    created_at: datetime
    projects_count: int = 0
    last_seen_at: Optional[datetime] = None


class AdminUserPage(BaseModel):
    items: List[AdminUserRead]
    total: int


class AdminProfileRead(BaseModel):
    """What the student shows on their own profile; nothing private."""
    model_config = ConfigDict(from_attributes=True)

    username: Optional[str] = None
    headline: Optional[str] = None
    university: Optional[str] = None
    degree: Optional[str] = None
    graduation_year: Optional[int] = None
    github_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    portfolio_url: Optional[str] = None


class AdminUserActivity(BaseModel):
    projects_total: int = 0
    projects_by_status: Dict[str, int] = {}
    applications_total: int = 0
    internal_applications: int = 0
    resumes: int = 0
    ats_scans: int = 0
    last_ats_score: Optional[int] = None
    last_ats_at: Optional[datetime] = None
    placement_downloads: int = 0
    career_discovery_status: str = "not_started"
    target_role: Optional[str] = None
    skills_tracked: int = 0


class AdminRecentProject(BaseModel):
    title: str
    slug: str
    status: str
    updated_at: datetime


class AdminRecentApplication(BaseModel):
    company_name: str
    position_title: str
    status: str
    applied_date: datetime
    internal: bool


class AdminUserDetail(AdminUserRead):
    profile: Optional[AdminProfileRead] = None
    activity: AdminUserActivity
    recent_projects: List[AdminRecentProject] = []
    recent_applications: List[AdminRecentApplication] = []


RECENT_LIMIT = 5


class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[UserRole] = None


router = APIRouter(
    prefix="/admin/users",
    tags=["Admin users"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


def _configured_admin_emails() -> set:
    emails = {str(e).strip().lower() for e in (getattr(settings, "ADMIN_EMAILS", None) or [])}
    if getattr(settings, "ADMIN_EMAIL", None):
        emails.add(settings.ADMIN_EMAIL.strip().lower())
    emails.discard("")
    return emails


def _filters(search: Optional[str], role: Optional[UserRole], status_filter: StatusFilter) -> list:
    conditions = []
    if search and search.strip():
        term = search.strip().lower()
        conditions.append(or_(
            func.lower(User.full_name).contains(term, autoescape=True),
            func.lower(User.email).contains(term, autoescape=True),
        ))
    if role is not None:
        conditions.append(User.role == role)
    if status_filter == "active":
        conditions.append(User.is_active.is_(True))
    elif status_filter == "disabled":
        conditions.append(User.is_active.is_(False))
    return conditions


async def _rows(db: AsyncSession, conditions: list, limit: int, offset: int) -> List[AdminUserRead]:
    projects = (
        select(func.count(Project.id)).where(Project.owner_id == User.id).correlate(User).scalar_subquery()
    )
    last_seen = (
        select(func.max(AuthSession.created_at)).where(AuthSession.user_id == User.id).correlate(User).scalar_subquery()
    )
    stmt = (
        select(User, projects, last_seen)
        .where(*conditions)
        .order_by(User.created_at.desc(), User.id)
        .offset(offset)
        .limit(limit)
    )
    items = []
    for user, project_count, seen in (await db.execute(stmt)).all():
        item = AdminUserRead.model_validate(user)
        item.projects_count = project_count or 0
        item.last_seen_at = seen
        items.append(item)
    return items


@router.get("", response_model=AdminUserPage)
async def list_users(
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[UserRole] = Query(None),
    status_filter: StatusFilter = Query("all", alias="status"),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    conditions = _filters(search, role, status_filter)
    total = (await db.execute(select(func.count(User.id)).where(*conditions))).scalar() or 0
    return AdminUserPage(items=await _rows(db, conditions, limit, offset), total=total)


def _csv_cell(value) -> str:
    text = "" if value is None else str(value)
    # Stop spreadsheet apps from running a cell as a formula.
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/export")
async def export_users(
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[UserRole] = Query(None),
    status_filter: StatusFilter = Query("all", alias="status"),
    db: AsyncSession = Depends(get_db),
):
    rows = await _rows(db, _filters(search, role, status_filter), EXPORT_LIMIT, 0)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Name", "Email", "Role", "Status", "Verified", "Joined", "Last seen", "Projects"])
    for u in rows:
        writer.writerow([_csv_cell(v) for v in (
            u.full_name, u.email, u.role.value, "Active" if u.is_active else "Disabled",
            "Yes" if u.is_verified else "No", u.created_at.date().isoformat(),
            u.last_seen_at.date().isoformat() if u.last_seen_at else "", u.projects_count,
        )])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="aspirepath-users-{stamp}.csv"'},
    )


async def _count(db: AsyncSession, stmt) -> int:
    return int((await db.execute(stmt)).scalar() or 0)


@router.get("/{user_id}", response_model=AdminUserDetail)
async def get_user_detail(user_id: UUID, db: AsyncSession = Depends(get_db)):
    """Profile basics and activity counts for one account. Counts and statuses only, no content."""
    rows = await _rows(db, [User.id == user_id], 1, 0)
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    profile = (await db.execute(select(Profile).where(Profile.user_id == user_id))).scalar_one_or_none()
    by_status = {
        name: count for name, count in (await db.execute(
            select(Project.status, func.count(Project.id)).where(Project.owner_id == user_id).group_by(Project.status)
        )).all()
    }
    last_scan = (await db.execute(
        select(AtsAnalysis.score, AtsAnalysis.created_at)
        .where(AtsAnalysis.user_id == user_id)
        .order_by(AtsAnalysis.created_at.desc())
        .limit(1)
    )).first()
    discovery = (await db.execute(
        select(StudentCareerDiscovery.status).where(StudentCareerDiscovery.user_id == user_id)
    )).scalar_one_or_none()
    target = (await db.execute(
        select(StudentTargetRole.target_role).where(StudentTargetRole.user_id == user_id)
    )).scalar_one_or_none()

    activity = AdminUserActivity(
        projects_total=sum(by_status.values()),
        projects_by_status=by_status,
        applications_total=await _count(db, select(func.count(JobApplication.id)).where(JobApplication.user_id == user_id)),
        internal_applications=await _count(db, select(func.count(JobApplication.id)).where(
            JobApplication.user_id == user_id, JobApplication.job_id.is_not(None))),
        resumes=await _count(db, select(func.count(Resume.id)).where(Resume.user_id == user_id)),
        ats_scans=await _count(db, select(func.count(AtsAnalysis.id)).where(AtsAnalysis.user_id == user_id)),
        last_ats_score=last_scan[0] if last_scan else None,
        last_ats_at=last_scan[1] if last_scan else None,
        placement_downloads=await _count(db, select(func.count(UsageEvent.id)).where(
            UsageEvent.user_id == user_id, UsageEvent.kind == "prep_download")),
        career_discovery_status=discovery or "not_started",
        target_role=target,
        skills_tracked=await _count(db, select(func.count(StudentSkill.id)).where(StudentSkill.user_id == user_id)),
    )
    recent_projects = (await db.execute(
        select(Project).where(Project.owner_id == user_id)
        .order_by(Project.updated_at.desc(), Project.id).limit(RECENT_LIMIT)
    )).scalars().all()
    recent_applications = (await db.execute(
        select(JobApplication).where(JobApplication.user_id == user_id)
        .order_by(JobApplication.applied_date.desc(), JobApplication.id).limit(RECENT_LIMIT)
    )).scalars().all()

    return AdminUserDetail(
        **rows[0].model_dump(),
        profile=AdminProfileRead.model_validate(profile) if profile else None,
        activity=activity,
        recent_projects=[
            AdminRecentProject(title=p.title, slug=p.slug, status=p.status, updated_at=p.updated_at)
            for p in recent_projects
        ],
        recent_applications=[
            AdminRecentApplication(
                company_name=a.company_name, position_title=a.position_title, status=a.status,
                applied_date=a.applied_date, internal=a.job_id is not None,
            )
            for a in recent_applications
        ],
    )


@router.patch("/{user_id}", response_model=AdminUserRead)
async def update_user(
    user_id: UUID,
    payload: AdminUserUpdate,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_active_user),
):
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if payload.is_active is None and payload.role is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nothing to change.")

    removes_admin = user.role == UserRole.ADMIN and (
        payload.is_active is False or (payload.role is not None and payload.role != UserRole.ADMIN)
    )
    if user.id == current_admin.id and removes_admin:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot disable or demote your own account.")
    if removes_admin and user.email.strip().lower() in _configured_admin_emails():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account is an admin in the server settings. Change it there.",
        )

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not payload.is_active:
            # Sign the account out everywhere.
            await db.execute(
                update(AuthSession)
                .where(AuthSession.user_id == user.id, AuthSession.invalidated_at.is_(None))
                .values(invalidated_at=datetime.now(timezone.utc))
            )
    await db.commit()
    rows = await _rows(db, [User.id == user.id], 1, 0)
    return rows[0]
