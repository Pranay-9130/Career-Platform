"""Bulk email from admins to students, sent in small batches in the background."""
import asyncio
import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.admin_tools import AdminEmailCampaign, EmailOptOut
from app.models.profile import Profile
from app.models.user import User, UserRole
from app.services.email_service import EmailService

logger = logging.getLogger(__name__)

MAX_SUBJECT_CHARS = 200
MAX_BODY_CHARS = 5000
BATCH_SIZE = 20
BATCH_PAUSE_SECONDS = 2.0
DELETED_EMAIL_SUFFIX = "@deleted.example.com"
# The same email to the same students is refused for this long, and while a copy is still going out.
DUPLICATE_WINDOW = timedelta(minutes=30)


def recipients_query(audience: Optional[dict[str, Any]] = None, include_opted_out: bool = False):
    """Active students narrowed by the audience filter.

    Students who turned off admin emails are left out, unless include_opted_out is set for in-app notices.
    """
    audience = audience or {}
    conditions = [
        User.role == UserRole.STUDENT,
        User.is_active.is_(True),
        ~User.email.endswith(DELETED_EMAIL_SUFFIX),
    ]
    if not include_opted_out:
        conditions.append(User.id.not_in(select(EmailOptOut.user_id)))
    stmt = select(User.id, User.email, User.full_name).where(*conditions).order_by(User.created_at, User.id)
    if audience.get("verified_only"):
        stmt = stmt.where(User.is_verified.is_(True))
    year = audience.get("graduation_year")
    if year:
        stmt = stmt.where(User.id.in_(select(Profile.user_id).where(Profile.graduation_year == int(year))))
    years = audience.get("graduation_years")
    if years:
        stmt = stmt.where(User.id.in_(
            select(Profile.user_id).where(Profile.graduation_year.in_([int(y) for y in years]))
        ))
    return stmt


async def count_recipients(
    db: AsyncSession, audience: Optional[dict[str, Any]] = None, include_opted_out: bool = False
) -> int:
    rows = (await db.execute(recipients_query(audience, include_opted_out))).all()
    return len(rows)


def unsubscribe_token(user_id: uuid.UUID) -> str:
    sig = hmac.new(settings.JWT_SECRET.encode(), f"unsubscribe:{user_id}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"{user_id}.{sig}"


def read_unsubscribe_token(token: str) -> Optional[uuid.UUID]:
    raw_id, _, sig = (token or "").partition(".")
    try:
        user_id = uuid.UUID(raw_id)
    except ValueError:
        return None
    expected = unsubscribe_token(user_id).partition(".")[2]
    return user_id if hmac.compare_digest(sig, expected) else None


def _unsubscribe_url(user_id: uuid.UUID) -> str:
    site = settings.FRONTEND_URL.rstrip("/")
    return f"{site}/api/email/unsubscribe?token={unsubscribe_token(user_id)}"


def render_email(subject: str, body: str, user_id: uuid.UUID) -> str:
    paragraphs = [p.strip() for p in body.replace("\r\n", "\n").split("\n\n") if p.strip()]
    paragraphs.append(
        "You get this because you have an AspirePath student account. "
        f"To stop these emails, open {_unsubscribe_url(user_id)} or turn them off in your profile."
    )
    return EmailService._plain_notice(subject, paragraphs)


async def find_duplicate(
    db: AsyncSession, subject: str, body: str, audience: Optional[dict[str, Any]]
) -> Optional[AdminEmailCampaign]:
    """An earlier campaign with the same text and audience that is still sending or was created recently."""
    since = datetime.now(timezone.utc) - DUPLICATE_WINDOW
    candidates = (await db.execute(
        select(AdminEmailCampaign).where(AdminEmailCampaign.subject == subject.strip())
    )).scalars().all()
    for campaign in candidates:
        created = campaign.created_at
        if created is not None and created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        recent = created is not None and created >= since
        if (campaign.status in ("queued", "sending") or recent) \
                and campaign.body == body.strip() and (campaign.audience or {}) == (audience or {}):
            return campaign
    return None


async def create_campaign(
    db: AsyncSession, admin: User, subject: str, body: str, audience: Optional[dict[str, Any]]
) -> AdminEmailCampaign:
    campaign = AdminEmailCampaign(
        created_by=admin.id,
        subject=subject.strip(),
        body=body.strip(),
        audience=audience or {},
        status="queued",
        total=await count_recipients(db, audience),
        sent=0,
        failed=0,
    )
    db.add(campaign)
    await db.flush()
    return campaign


async def send_campaign(db: AsyncSession, campaign_id: uuid.UUID) -> None:
    campaign = await db.get(AdminEmailCampaign, campaign_id)
    if campaign is None or campaign.status not in ("queued", "sending"):
        return
    campaign.status = "sending"
    await db.commit()

    recipients = (await db.execute(recipients_query(campaign.audience))).all()
    campaign.total = len(recipients)
    for start in range(0, len(recipients), BATCH_SIZE):
        for user_id, email, _name in recipients[start:start + BATCH_SIZE]:
            try:
                ok = await EmailService._dispatch_email(
                    to_email=email,
                    subject=campaign.subject,
                    html_body=render_email(campaign.subject, campaign.body, user_id),
                )
            except Exception:
                logger.warning("Bulk email to %s failed", user_id, exc_info=True)
                ok = False
            if ok:
                campaign.sent += 1
            else:
                campaign.failed += 1
        await db.commit()
        if start + BATCH_SIZE < len(recipients) and BATCH_PAUSE_SECONDS:
            await asyncio.sleep(BATCH_PAUSE_SECONDS)

    campaign.status = "sent" if campaign.sent or not campaign.total else "failed"
    await db.commit()


async def run_campaign(session_factory, campaign_id: uuid.UUID) -> None:
    async with session_factory() as db:
        try:
            await send_campaign(db, campaign_id)
        except Exception:
            logger.exception("Bulk email campaign %s stopped", campaign_id)
            await db.rollback()
            campaign = await db.get(AdminEmailCampaign, campaign_id)
            if campaign is not None:
                campaign.status = "failed"
                await db.commit()
