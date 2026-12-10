"""Reports on published projects: students file them, admins resolve them."""
from datetime import datetime, timezone
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.database import get_db
from app.models.notification import Notification
from app.models.project import Project
from app.models.project_report import REPORT_STATUSES, ProjectReport
from app.models.user import User, UserRole
from app.services.admin_audit import audit_admin_writes

Reason = Literal["copied", "broken_link", "harmful", "spam", "other"]
# Same wording as REPORT_REASONS in frontend/src/utils/projectReports.js.
REASON_LABELS = {
    "copied": "Copied from someone else",
    "broken_link": "Broken link or missing code",
    "harmful": "Harmful or unsafe content",
    "spam": "Spam or advertising",
    "other": "Something else",
}


class ReportIn(BaseModel):
    reason: Reason
    details: Optional[str] = Field(None, max_length=1000)


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    reason: str
    details: Optional[str] = None
    status: str
    created_at: datetime


class AdminReportOut(ReportOut):
    project_id: UUID
    project_title: str
    project_slug: str
    project_status: str
    admin_note: Optional[str] = None
    resolved_at: Optional[datetime] = None


class AdminReportPage(BaseModel):
    items: List[AdminReportOut]
    total: int


class ResolveIn(BaseModel):
    # unpublish hides the project; resolve closes the report as handled; dismiss closes it as not a problem.
    action: Literal["unpublish", "resolve", "dismiss"]
    note: Optional[str] = Field(None, max_length=1000)


router = APIRouter(prefix="/projects", tags=["Project reports"])

admin_router = APIRouter(
    prefix="/admin/project-reports",
    tags=["Admin project reports"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


@router.post("/{slug}/report", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
async def report_project(
    slug: str,
    payload: ReportIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    project = (await db.execute(select(Project).where(Project.slug == slug))).scalar_one_or_none()
    if not project or project.status != "Published":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    if project.owner_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot report your own project.")
    existing = (await db.execute(
        select(ProjectReport.id).where(
            ProjectReport.project_id == project.id,
            ProjectReport.reporter_id == current_user.id,
            ProjectReport.status == "open",
        )
    )).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You already reported this project. An admin will look at it.")
    report = ProjectReport(
        project_id=project.id,
        reporter_id=current_user.id,
        reason=payload.reason,
        details=(payload.details or "").strip() or None,
        status="open",
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return report


def _admin_view(report: ProjectReport, project: Project) -> AdminReportOut:
    return AdminReportOut(
        id=report.id,
        reason=report.reason,
        details=report.details,
        status=report.status,
        created_at=report.created_at,
        admin_note=report.admin_note,
        resolved_at=report.resolved_at,
        project_id=project.id,
        project_title=project.title,
        project_slug=project.slug,
        project_status=project.status,
    )


@admin_router.get("", response_model=AdminReportPage)
async def list_reports(
    status_filter: str = Query("open", alias="status"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    if status_filter not in REPORT_STATUSES and status_filter != "all":
        raise HTTPException(status_code=422, detail="Unknown status.")
    query = select(ProjectReport, Project).join(Project, Project.id == ProjectReport.project_id)
    count = select(func.count()).select_from(ProjectReport)
    if status_filter != "all":
        query = query.where(ProjectReport.status == status_filter)
        count = count.where(ProjectReport.status == status_filter)
    rows = (await db.execute(query.order_by(ProjectReport.created_at.desc()).limit(limit).offset(offset))).all()
    total = int((await db.execute(count)).scalar() or 0)
    return AdminReportPage(items=[_admin_view(r, p) for r, p in rows], total=total)


@admin_router.post("/{report_id}/resolve", response_model=AdminReportOut)
async def resolve_report(
    report_id: UUID,
    payload: ResolveIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    report = await db.get(ProjectReport, report_id)
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
    if report.status != "open":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This report is already closed.")
    project = await db.get(Project, report.project_id)
    now = datetime.now(timezone.utc)
    if payload.action == "unpublish" and project.status == "Published":
        project.status = "Unpublished"
        project.is_featured = False
        # The admin note stays internal; the owner learns the report reason only.
        db.add(Notification(
            user_id=project.owner_id,
            title=f"Project unpublished: {project.title}",
            message=(
                f"An admin took '{project.title}' off the public showcase after a report "
                f"({REASON_LABELS.get(report.reason, 'Something else')})."
            ),
            type="WARNING",
            link_url="/my-projects",
            is_read=False,
        ))
    report.status = "dismissed" if payload.action == "dismiss" else "resolved"
    report.admin_note = (payload.note or "").strip() or None
    report.resolved_by_id = current_user.id
    report.resolved_at = now
    await db.commit()
    await db.refresh(report)
    await db.refresh(project)
    return _admin_view(report, project)
