"""Self-service account deletion.

A request starts a grace period. Signing in again before it ends cancels the
request. When it ends, personal data is removed and the user row is kept as an
anonymous "Deleted user" so comments and job application history stay intact.
"""
import asyncio
import json
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.security import get_password_hash
from app.models.account_deletion import AccountDeletionRequest
from app.models.announcement import UserAnnouncementTracking
from app.models.admin_tools import EmailOptOut
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.career_discovery import StudentCareerDiscovery, CareerAssessmentArchive
from app.models.preparation_practice import PreparationAttempt, PreparationInterview, PreparationQuestionReport, CodingPracticeResult
from app.models.job_application import JobApplication
from app.models.job_bookmark import JobBookmark
from app.models.institution import (
    CollegeRequest,
    FacultyMembership,
    MembershipEvent,
    MembershipRequest,
    RecoveryEmail,
    StudentMembership,
)
from app.models.marketplace import ACCESS_ORDER_STATUSES, MarketplaceListing, MarketplaceOrder
from app.models.notification import Notification
from app.models.placement_profile import AcademicChangeRequest, PlacementProfile
from app.models.campus_drive import CampusNotice, EligibilityResult, PlacementApplication
from app.models.mock_test import MockTestParticipant
from app.models.password_reset import PasswordResetOTP, PasswordResetToken
from app.models.profile import Profile
from app.models.project import Project
from app.models.project_bookmark import ProjectBookmark
from app.models.project_comment import ProjectComment
from app.models.project_report import ProjectReport
from app.models.usage_event import UsageEvent
from app.models.project_screenshot import ProjectScreenshot
from app.models.project_star import ProjectStar
from app.models.resume import Resume
from app.models.skill_intelligence import StudentSkill, StudentTargetRole
from app.models.stored_archive import StoredArchive
from app.models.stored_image import StoredImage
from app.models.user import User

logger = logging.getLogger(__name__)

GRACE_PERIOD_DAYS = 30
DELETED_NAME = "Deleted user"
PURGE_INTERVAL_SECONDS = 6 * 60 * 60


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def schedule_deletion(db: AsyncSession, user: User) -> datetime:
    """Record the request (idempotent) and return when the account will be deleted."""
    existing = (await db.execute(
        select(AccountDeletionRequest).where(AccountDeletionRequest.user_id == user.id)
    )).scalar_one_or_none()
    if existing:
        return _as_utc(existing.purge_after)
    purge_after = datetime.now(timezone.utc) + timedelta(days=GRACE_PERIOD_DAYS)
    db.add(AccountDeletionRequest(user_id=user.id, purge_after=purge_after))
    return purge_after


async def cancel_deletion(db: AsyncSession, user_id) -> bool:
    """Drop a pending request. Returns True if there was one."""
    result = await db.execute(
        delete(AccountDeletionRequest)
        .where(AccountDeletionRequest.user_id == user_id)
        .returning(AccountDeletionRequest.id)
    )
    return result.first() is not None


def _owner_handles(user: User, username: Optional[str]) -> set[str]:
    handles = {user.email.strip().lower()}
    if username:
        handles.add(username.strip().lower())
    return handles


def _is_owner_entry(entry, handles: set[str], full_name: str) -> bool:
    if isinstance(entry, dict):
        for key in ("profile_username", "email"):
            value = entry.get(key)
            if isinstance(value, str) and value.strip().lower() in handles:
                return True
        return False
    return isinstance(entry, str) and entry.strip().lower() == full_name.strip().lower()


async def anonymize_user(db: AsyncSession, user: User) -> None:
    """Remove the student's personal data. The caller commits."""
    uid = user.id
    profile = (await db.execute(select(Profile).where(Profile.user_id == uid))).scalar_one_or_none()
    handles = _owner_handles(user, profile.username if profile else None)

    # Published projects that list other people stay up for them, credited to "Deleted user".
    projects = (await db.execute(select(Project).where(Project.owner_id == uid))).scalars().all()
    # Marketplace listings come down, but buyers keep the projects they already got.
    await db.execute(update(MarketplaceListing).where(MarketplaceListing.seller_id == uid).values(status="delisted"))
    sold = set((await db.execute(
        select(MarketplaceOrder.project_id).where(
            MarketplaceOrder.seller_id == uid, MarketplaceOrder.status.in_(ACCESS_ORDER_STATUSES)
        )
    )).scalars().all())
    kept, removed = [], []
    for project in projects:
        others = [c for c in (project.contributors or []) if not _is_owner_entry(c, handles, user.full_name)]
        if project.id in sold:
            project.contributors = others
            if not (project.status == "Published" and others):
                project.status = "Removed"
            kept.append(project)
        elif project.status == "Published" and others:
            project.contributors = others
            kept.append(project)
        else:
            removed.append(project.id)

    # Reports the student filed stay for moderation, but no longer point at them.
    await db.execute(update(ProjectReport).where(ProjectReport.reporter_id == uid).values(reporter_id=None))
    await db.execute(update(UsageEvent).where(UsageEvent.user_id == uid).values(user_id=None))

    if removed:
        for model in (ProjectBookmark, ProjectStar, ProjectComment, ProjectScreenshot, ProjectReport):
            await db.execute(delete(model).where(model.project_id.in_(removed)))
        await db.execute(delete(Project).where(Project.id.in_(removed)))

    # Files used by kept projects stay; everything else the student uploaded goes.
    kept_refs = [p.cover_image_url or "" for p in kept] + [p.zip_storage_key or "" for p in kept]
    kept_refs += [json.dumps(p.screenshots or []) for p in kept]
    if kept:
        shot_urls = (await db.execute(
            select(ProjectScreenshot.image_url).where(ProjectScreenshot.project_id.in_([p.id for p in kept]))
        )).scalars().all()
        kept_refs += list(shot_urls)
    kept_blob = "\n".join(kept_refs)
    for model in (StoredImage, StoredArchive):
        keys = (await db.execute(select(model.storage_key).where(model.owner_id == uid))).scalars().all()
        drop = [k for k in keys if k not in kept_blob]
        if drop:
            await db.execute(delete(model).where(model.owner_id == uid, model.storage_key.in_(drop)))

    # Bookmarks are private, so remove them and keep the public counts honest.
    bookmarked = (await db.execute(
        select(ProjectBookmark.project_id).where(ProjectBookmark.user_id == uid)
    )).scalars().all()
    for project_id in bookmarked:
        await db.execute(
            update(Project)
            .where(Project.id == project_id, Project.bookmarks_count > 0)
            .values(bookmarks_count=Project.bookmarks_count - 1)
        )

    for model in (
        ProjectBookmark, JobBookmark, Notification, Resume, StudentSkill, StudentTargetRole,
        StudentCareerDiscovery, CareerAssessmentArchive, PreparationAttempt, PreparationInterview, PreparationQuestionReport, CodingPracticeResult, UserAnnouncementTracking, PasswordResetToken, PasswordResetOTP,
        AuthSession, Profile, AccountDeletionRequest, AtsAnalysis, EmailOptOut,
        CampusNotice, EligibilityResult, PlacementApplication, MockTestParticipant, AcademicChangeRequest, PlacementProfile,
        MembershipRequest, MembershipEvent, RecoveryEmail, StudentMembership, FacultyMembership, CollegeRequest,
    ):
        await db.execute(delete(model).where(model.user_id == uid))

    # Application history is kept for placement numbers, without personal notes.
    await db.execute(
        update(JobApplication).where(JobApplication.user_id == uid).values(notes=None, next_interview_date=None)
    )

    await db.execute(
        update(User).where(User.id == uid).values(
            email=f"deleted-{uid.hex}@deleted.example.com",
            full_name=DELETED_NAME,
            hashed_password=await run_in_threadpool(get_password_hash, secrets.token_urlsafe(32)),
            google_sub=None,
            headline=None,
            avatar_url=None,
            is_active=False,
            is_verified=False,
        )
    )


async def purge_due_accounts(db: AsyncSession, now: Optional[datetime] = None) -> int:
    """Delete every account whose grace period has ended. Returns how many were deleted."""
    from app.api.dependencies.auth import invalidate_session_cache
    from app.services.email_service import EmailService

    now = now or datetime.now(timezone.utc)
    due = (await db.execute(
        select(AccountDeletionRequest.user_id).where(AccountDeletionRequest.purge_after <= now)
    )).scalars().all()
    deleted = 0
    for user_id in due:
        user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
        if not user:
            continue
        email, name = user.email, user.full_name
        try:
            await anonymize_user(db, user)
            await db.commit()
        except Exception:
            await db.rollback()
            logger.exception("Could not delete account %s", user_id)
            continue
        invalidate_session_cache(user_id=user_id)
        deleted += 1
        try:
            await EmailService.send_account_deleted_email(email, name)
        except Exception:
            logger.warning("Account deleted email failed for %s", user_id, exc_info=True)
    return deleted


async def purge_loop(session_factory, interval_seconds: int = PURGE_INTERVAL_SECONDS) -> None:
    """Background task: purge due accounts now and then every interval."""
    while True:
        try:
            async with session_factory() as session:
                count = await purge_due_accounts(session)
                if count:
                    logger.info("Deleted %s account(s) after the grace period", count)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.warning("Account purge run failed", exc_info=True)
        await asyncio.sleep(interval_seconds)
