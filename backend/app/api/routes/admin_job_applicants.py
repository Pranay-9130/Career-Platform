"""Admins see and manage applications students send through AspirePath, and tell students about new jobs."""
import csv
import io
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.api.routes.admin_tools import schedule_campaign
from app.core.database import get_db
from app.models.admin_tools import AdminEmailCampaign
from app.models.job import Job
from app.models.job_announcement import JobAnnouncement
from app.models.job_application import JobApplication
from app.models.notification import Notification
from app.models.profile import Profile
from app.models.user import User, UserRole
from app.services import bulk_email, job_announcements
from app.services.admin_audit import audit_admin_writes

# "Saved" is a student's own reminder to apply later, so it is never shown as an application.
ApplicantStatus = Literal["Applied", "Interviewing", "Offer", "Rejected"]
APPLICANT_STATUSES = ("Applied", "Interviewing", "Offer", "Rejected")
EXPORT_LIMIT = 5000

require_admin = require_role(UserRole.ADMIN)
router = APIRouter(
    prefix="/admin",
    tags=["Admin job applicants"],
    dependencies=[Depends(require_admin), Depends(audit_admin_writes, scope="function")],
)


class ApplicantJob(BaseModel):
    id: UUID
    title: str
    company_name: str
    is_active: bool
    application_method: str
    deadline: Optional[datetime] = None
    eligible_batches: List[str] = []


class Applicant(BaseModel):
    id: UUID
    user_id: UUID
    full_name: str
    email: str
    username: Optional[str] = None
    university: Optional[str] = None
    graduation_year: Optional[int] = None
    status: str
    applied_date: datetime
    updated_at: datetime


class ApplicantPage(BaseModel):
    job: ApplicantJob
    items: List[Applicant]
    total: int
    status_counts: Dict[str, int]


class ApplicantUpdate(BaseModel):
    status: ApplicantStatus


def _applicant_filters(job_id: UUID, status_filter: Optional[str], search: Optional[str]) -> list:
    conditions = [JobApplication.job_id == job_id, JobApplication.status.in_(APPLICANT_STATUSES)]
    if status_filter:
        conditions.append(JobApplication.status == status_filter)
    if search and search.strip():
        term = search.strip().lower()
        conditions.append(or_(
            func.lower(User.full_name).contains(term, autoescape=True),
            func.lower(User.email).contains(term, autoescape=True),
        ))
    return conditions


def _applicant_query(conditions: list):
    return (
        select(JobApplication, User, Profile)
        .join(User, User.id == JobApplication.user_id)
        .outerjoin(Profile, Profile.user_id == User.id)
        .where(*conditions)
    )


def _to_applicant(application: JobApplication, user: User, profile: Optional[Profile]) -> Applicant:
    return Applicant(
        id=application.id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        username=profile.username if profile else None,
        university=profile.university if profile else None,
        graduation_year=profile.graduation_year if profile else None,
        status=application.status,
        applied_date=application.applied_date,
        updated_at=application.updated_at,
    )


async def _get_job(db: AsyncSession, job_id: UUID) -> Job:
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return job


@router.get("/jobs/applicant-counts", response_model=Dict[str, int])
async def applicant_counts(db: AsyncSession = Depends(get_db)):
    """Applications received through AspirePath, per job (jobs without any are left out)."""
    rows = (await db.execute(
        select(JobApplication.job_id, func.count(JobApplication.id))
        .where(JobApplication.job_id.is_not(None), JobApplication.status.in_(APPLICANT_STATUSES))
        .group_by(JobApplication.job_id)
    )).all()
    return {str(job_id): count for job_id, count in rows}


@router.get("/jobs/{job_id}/applicants", response_model=ApplicantPage)
async def list_applicants(
    job_id: UUID,
    status_filter: Optional[ApplicantStatus] = Query(None, alias="status"),
    search: Optional[str] = Query(None, max_length=100),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    job = await _get_job(db, job_id)
    conditions = _applicant_filters(job_id, status_filter, search)
    total = (await db.execute(
        select(func.count(JobApplication.id)).join(User, User.id == JobApplication.user_id).where(*conditions)
    )).scalar() or 0
    rows = (await db.execute(
        _applicant_query(conditions)
        .order_by(JobApplication.applied_date.desc(), JobApplication.id)
        .offset(offset)
        .limit(limit)
    )).all()
    counts = dict((await db.execute(
        select(JobApplication.status, func.count(JobApplication.id))
        .where(JobApplication.job_id == job_id, JobApplication.status.in_(APPLICANT_STATUSES))
        .group_by(JobApplication.status)
    )).all())
    return ApplicantPage(
        job=ApplicantJob(
            id=job.id,
            title=job.title,
            company_name=job.company_name,
            is_active=job.is_active,
            application_method=job.application_method or "INTERNAL",
            deadline=job.deadline,
            eligible_batches=list(job.eligible_batches or []),
        ),
        items=[_to_applicant(a, u, p) for a, u, p in rows],
        total=total,
        status_counts={name: counts.get(name, 0) for name in APPLICANT_STATUSES},
    )


def _csv_cell(value) -> str:
    text = "" if value is None else str(value)
    # Stop spreadsheet apps from running a cell as a formula.
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/jobs/{job_id}/applicants/export")
async def export_applicants(
    job_id: UUID,
    status_filter: Optional[ApplicantStatus] = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
):
    job = await _get_job(db, job_id)
    rows = (await db.execute(
        _applicant_query(_applicant_filters(job_id, status_filter, None))
        .order_by(JobApplication.applied_date, JobApplication.id)
        .limit(EXPORT_LIMIT)
    )).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(["Name", "Email", "University", "Batch", "Status", "Applied on"])
    for application, user, profile in rows:
        writer.writerow([_csv_cell(v) for v in (
            user.full_name,
            user.email,
            profile.university if profile else "",
            profile.graduation_year if profile else "",
            application.status,
            application.applied_date.date().isoformat() if application.applied_date else "",
        )])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="applicants-{str(job.id)[:8]}-{stamp}.csv"'},
    )


@router.patch("/job-applications/{application_id}", response_model=Applicant)
async def update_applicant(application_id: UUID, payload: ApplicantUpdate, db: AsyncSession = Depends(get_db)):
    application = await db.get(JobApplication, application_id)
    # Only applications sent through AspirePath belong to the admin; personal tracker rows stay private.
    if application is None or application.job_id is None or application.status not in APPLICANT_STATUSES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found")

    if application.status != payload.status:
        application.status = payload.status
        db.add(Notification(
            user_id=application.user_id,
            title=f"Application update: {application.position_title} at {application.company_name}",
            message=f"Your application for {application.position_title} at {application.company_name} "
                    f"is now: {payload.status}.",
            type="APPLICATION",
            link_url="/applications",
            is_read=False,
        ))
        await db.commit()
        await db.refresh(application)

    user = await db.get(User, application.user_id)
    profile = (await db.execute(select(Profile).where(Profile.user_id == application.user_id))).scalar_one_or_none()
    return _to_applicant(application, user, profile)



class AnnouncementRequest(BaseModel):
    in_app: bool = True
    email: bool = True
    eligible_only: bool = True

    @model_validator(mode="after")
    def _needs_a_channel(self):
        if not (self.in_app or self.email):
            raise ValueError("Choose in-app, email or both.")
        return self


class AnnouncementEmail(BaseModel):
    status: str
    total: int
    sent: int
    failed: int


class AnnouncementRead(BaseModel):
    id: UUID
    in_app: bool
    in_app_count: int
    email: Optional[AnnouncementEmail] = None
    batches: List[int]
    sent_by: Optional[str] = None
    created_at: datetime


class AnnouncementState(BaseModel):
    announcement: Optional[AnnouncementRead] = None
    can_announce: bool
    reason: Optional[str] = None
    batches: List[int]
    recipients: Dict[str, int]


ALREADY_ANNOUNCED = "Students were already told about this job."


async def _announcement_read(db: AsyncSession, row: JobAnnouncement) -> AnnouncementRead:
    campaign = await db.get(AdminEmailCampaign, row.email_campaign_id) if row.email_campaign_id else None
    sender = await db.get(User, row.sent_by) if row.sent_by else None
    return AnnouncementRead(
        id=row.id,
        in_app=row.in_app,
        in_app_count=row.in_app_count,
        email=AnnouncementEmail(
            status=campaign.status, total=campaign.total, sent=campaign.sent, failed=campaign.failed
        ) if campaign else None,
        batches=list(row.batches or []),
        sent_by=sender.full_name if sender else None,
        created_at=row.created_at,
    )


async def _find_announcement(db: AsyncSession, job_id: UUID) -> Optional[JobAnnouncement]:
    return (await db.execute(
        select(JobAnnouncement).where(JobAnnouncement.job_id == job_id)
    )).scalar_one_or_none()


@router.get("/jobs/{job_id}/announcement", response_model=AnnouncementState)
async def announcement_state(
    job_id: UUID,
    eligible_only: bool = Query(True),
    db: AsyncSession = Depends(get_db),
):
    """Whether students can be told about this job, how many would hear, and what was sent before."""
    job = await _get_job(db, job_id)
    row = await _find_announcement(db, job_id)
    reason = (
        f"{ALREADY_ANNOUNCED[:-1]} on {row.created_at.strftime('%d %b %Y')}." if row is not None
        else job_announcements.closed_reason(job)
    )
    audience = job_announcements.audience_for(job, eligible_only)
    return AnnouncementState(
        announcement=await _announcement_read(db, row) if row is not None else None,
        can_announce=reason is None,
        reason=reason,
        batches=job_announcements.job_batches(job),
        recipients={
            "in_app": await bulk_email.count_recipients(db, audience, include_opted_out=True),
            "email": await bulk_email.count_recipients(db, audience),
        },
    )


@router.post("/jobs/{job_id}/announcement", response_model=AnnouncementRead, status_code=status.HTTP_201_CREATED)
async def announce_job(
    job_id: UUID,
    payload: AnnouncementRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Tell students about a job once: in-app to everyone in the audience, email to those who allow it."""
    job = await _get_job(db, job_id)
    if await _find_announcement(db, job_id) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_ANNOUNCED)
    reason = job_announcements.closed_reason(job)
    if reason:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=reason)

    audience = job_announcements.audience_for(job, payload.eligible_only)
    in_app_ids = [
        user_id for user_id, _email, _name in
        (await db.execute(bulk_email.recipients_query(audience, include_opted_out=True))).all()
    ] if payload.in_app else []
    email_total = await bulk_email.count_recipients(db, audience) if payload.email else 0
    if not in_app_ids and not email_total:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No students match this choice.")

    row = JobAnnouncement(
        job_id=job.id,
        sent_by=admin.id,
        in_app=payload.in_app,
        in_app_count=len(in_app_ids),
        batches=audience.get("graduation_years", []),
    )
    db.add(row)
    try:
        await db.flush()  # Claims the job first, so two admins cannot both announce it.
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_ANNOUNCED)

    if in_app_ids:
        title, message = job_announcements.notification_text(job)
        db.add_all([
            Notification(user_id=user_id, title=title, message=message, type="APPLICATION",
                         link_url=f"/jobs/{job.id}", is_read=False)
            for user_id in in_app_ids
        ])
    campaign = None
    if email_total:
        subject, body = job_announcements.email_text(job)
        campaign = await bulk_email.create_campaign(db, admin, subject, body, audience)
        row.email_campaign_id = campaign.id
    await db.commit()
    if campaign is not None:
        schedule_campaign(campaign.id)
    return await _announcement_read(db, row)
