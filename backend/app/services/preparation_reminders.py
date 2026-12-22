"""Opt-in weekly preparation reminders, claimed once per learner and local week."""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, func

from app.core.config import settings
from app.models.admin_tools import EmailOptOut
from app.models.preparation_practice import PreparationAttempt
from app.models.skill_intelligence import StudentTargetRole
from app.models.user import User
from app.services.email_service import EmailService
from app.services.platform_settings import load_settings

logger = logging.getLogger(__name__)


async def dispatch_reminders(db, current=None, send=None):
    flags = await load_settings(db)
    if not flags.interactive_preparation or not flags.preparation_email_reminders:
        return 0
    current = current or datetime.now(timezone.utc)
    send = send or EmailService.send_preparation_reminder_email
    ids = (await db.execute(select(StudentTargetRole.user_id).join(User, User.id == StudentTargetRole.user_id)
        .where(User.is_active.is_(True), User.is_verified.is_(True),
               StudentTargetRole.preferences["preparation"]["email_reminders"].as_boolean().is_(True)))).scalars().all()
    sent = 0
    for user_id in ids:
        pref = (await db.execute(select(StudentTargetRole).where(StudentTargetRole.user_id == user_id).with_for_update())).scalar_one_or_none()
        if not pref:
            continue
        prefs = dict(pref.preferences or {})
        prep = dict(prefs.get("preparation", {}))
        local = current + timedelta(minutes=max(-720, min(840, int(prep.get("utc_offset_minutes", 0)))))
        week_start = local.date() - timedelta(days=local.weekday())
        week = week_start.isoformat()
        opted_out = (await db.execute(select(EmailOptOut.id).where(EmailOptOut.user_id == user_id))).first()
        if not prep.get("email_reminders") or opted_out or prep.get("last_reminder_week") == week or local.weekday() < 3 or not 10 <= local.hour < 18:
            await db.rollback()
            continue
        count = (await db.execute(select(func.count(PreparationAttempt.id)).where(
            PreparationAttempt.user_id == user_id, PreparationAttempt.finished_at >= current - timedelta(days=7)))).scalar_one()
        if count >= int(prep.get("weekly_goal", 3)):
            await db.rollback()
            continue
        user = await db.get(User, user_id)
        if not user or not user.is_verified or not user.is_active:
            await db.rollback()
            continue
        # Persist the claim before dispatch. A crash can skip a reminder but cannot duplicate it.
        address = user.email
        prep["last_reminder_week"] = week
        pref.preferences = {**prefs, "preparation": prep}
        await db.commit()
        try:
            if await send(address):
                sent += 1
        except Exception:
            logger.warning("Preparation reminder delivery failed for user %s", user_id)
    return sent


async def reminder_loop(session_factory, interval=3600):
    while True:
        try:
            async with session_factory() as db:
                await dispatch_reminders(db)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Preparation reminder run failed.")
        await asyncio.sleep(interval)
