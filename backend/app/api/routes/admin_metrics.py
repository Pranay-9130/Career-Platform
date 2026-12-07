"""Platform metrics for the admin dashboard, counted from real rows."""
from datetime import datetime, timedelta, timezone
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.career_discovery import StudentCareerDiscovery
from app.models.job import Job
from app.models.placement_preparation import PreparationMaterial
from app.models.project import Project
from app.models.project_report import ProjectReport
from app.models.resume import Resume
from app.models.skill_intelligence import StudentSkill
from app.models.usage_event import UsageEvent
from app.models.user import User, UserRole

Window = Literal["7d", "30d", "90d", "all"]
WINDOW_DAYS = {"7d": 7, "30d": 30, "90d": 90, "all": None}


class UserMetrics(BaseModel):
    total: int
    students: int
    new: int
    active: int
    disabled: int


class AdminMetrics(BaseModel):
    window: Window
    since: Optional[datetime]
    users: UserMetrics
    jobs_total: int
    jobs_new: int
    projects_by_status: Dict[str, int]
    projects_new: int
    open_reports: int
    ats_scans: int
    resumes_created: int
    template_downloads: int
    prep_downloads: int
    prep_downloads_all_time: int
    discovery_completions: int
    skills_added: int
    skill_users: int
    kit_usage: Dict[str, int]


router = APIRouter(
    prefix="/admin/metrics",
    tags=["Admin metrics"],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)


def window_start(window: str, now: Optional[datetime] = None) -> Optional[datetime]:
    days = WINDOW_DAYS[window]
    if days is None:
        return None
    return (now or datetime.now(timezone.utc)) - timedelta(days=days)


async def _count(db: AsyncSession, stmt) -> int:
    return int((await db.execute(stmt)).scalar() or 0)


@router.get("", response_model=AdminMetrics)
async def get_metrics(window: Window = Query("30d"), db: AsyncSession = Depends(get_db)):
    since = window_start(window)

    def within(column):
        return [column >= since] if since is not None else []

    def usage(kind):
        return select(func.count(UsageEvent.id)).where(UsageEvent.kind == kind, *within(UsageEvent.created_at))

    status_rows = (await db.execute(select(Project.status, func.count(Project.id)).group_by(Project.status))).all()
    kit_rows = (
        await db.execute(
            select(UsageEvent.subject, func.count(UsageEvent.id))
            .where(UsageEvent.kind == "kit_tool_use", *within(UsageEvent.created_at))
            .group_by(UsageEvent.subject)
        )
    ).all()

    return AdminMetrics(
        window=window,
        since=since,
        users=UserMetrics(
            total=await _count(db, select(func.count(User.id))),
            students=await _count(db, select(func.count(User.id)).where(User.role == UserRole.STUDENT)),
            new=await _count(db, select(func.count(User.id)).where(*within(User.created_at))),
            # A session row is written at every sign-in and token refresh.
            active=await _count(db, select(func.count(distinct(AuthSession.user_id))).where(*within(AuthSession.created_at))),
            disabled=await _count(db, select(func.count(User.id)).where(User.is_active.is_(False))),
        ),
        jobs_total=await _count(db, select(func.count(Job.id))),
        jobs_new=await _count(db, select(func.count(Job.id)).where(*within(Job.created_at))),
        projects_by_status={status or "Unknown": count for status, count in status_rows},
        projects_new=await _count(db, select(func.count(Project.id)).where(*within(Project.created_at))),
        open_reports=await _count(db, select(func.count(ProjectReport.id)).where(ProjectReport.status == "open")),
        ats_scans=await _count(db, select(func.count(AtsAnalysis.id)).where(*within(AtsAnalysis.created_at))),
        resumes_created=await _count(db, select(func.count(Resume.id)).where(*within(Resume.created_at))),
        template_downloads=await _count(db, usage("template_download")),
        prep_downloads=await _count(db, usage("prep_download")),
        prep_downloads_all_time=await _count(db, select(func.coalesce(func.sum(PreparationMaterial.download_count), 0))),
        discovery_completions=await _count(
            db,
            select(func.count(StudentCareerDiscovery.id)).where(
                StudentCareerDiscovery.completed_at.is_not(None), *within(StudentCareerDiscovery.completed_at)
            ),
        ),
        skills_added=await _count(db, select(func.count(StudentSkill.id)).where(*within(StudentSkill.created_at))),
        skill_users=await _count(
            db, select(func.count(distinct(StudentSkill.user_id))).where(*within(StudentSkill.created_at))
        ),
        kit_usage={tool: count for tool, count in kit_rows if tool},
    )
