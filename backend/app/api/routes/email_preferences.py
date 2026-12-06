"""A student's choice to get, or stop, announcement emails from admins."""
import html

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.config import settings
from app.core.database import get_db
from app.models.admin_tools import EmailOptOut
from app.models.user import User
from app.services.bulk_email import read_unsubscribe_token

router = APIRouter(tags=["Email Preferences"])


class EmailPreferences(BaseModel):
    announcements: bool


async def _set_opt_out(db: AsyncSession, user_id, opted_out: bool) -> None:
    existing = (await db.execute(select(EmailOptOut).where(EmailOptOut.user_id == user_id))).scalar_one_or_none()
    if opted_out and existing is None:
        db.add(EmailOptOut(user_id=user_id))
    elif not opted_out and existing is not None:
        await db.execute(delete(EmailOptOut).where(EmailOptOut.user_id == user_id))
    await db.commit()


async def _is_opted_out(db: AsyncSession, user_id) -> bool:
    row = (await db.execute(select(EmailOptOut.id).where(EmailOptOut.user_id == user_id))).first()
    return row is not None


@router.get("/users/me/email-preferences", response_model=EmailPreferences)
async def get_email_preferences(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return EmailPreferences(announcements=not await _is_opted_out(db, current_user.id))


@router.put("/users/me/email-preferences", response_model=EmailPreferences)
async def update_email_preferences(
    payload: EmailPreferences,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    await _set_opt_out(db, current_user.id, not payload.announcements)
    return EmailPreferences(announcements=payload.announcements)


@router.get("/email/unsubscribe", response_class=HTMLResponse)
async def unsubscribe(token: str = Query(..., max_length=200), db: AsyncSession = Depends(get_db)):
    user_id = read_unsubscribe_token(token)
    if user_id is None or await db.get(User, user_id) is None:
        raise HTTPException(status_code=400, detail="This unsubscribe link is not valid.")
    await _set_opt_out(db, user_id, True)
    profile_url = html.escape(settings.FRONTEND_URL.rstrip("/") + "/profile")
    return HTMLResponse(f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unsubscribed | AspirePath</title></head>
<body style="font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; background: #F8FAFC; padding: 48px 16px; color: #0F172A;">
<main style="max-width: 480px; margin: 0 auto; background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 32px;">
<p style="font-weight: 800; font-size: 20px; margin: 0 0 16px;">AspirePath</p>
<h1 style="font-size: 18px;">You are unsubscribed</h1>
<p style="color: #334155; line-height: 1.6;">You will not get announcement emails from AspirePath admins any more.
Account emails, like password resets, still arrive.</p>
<p style="color: #334155; line-height: 1.6;">Changed your mind? Turn them back on in <a href="{profile_url}">your profile</a>.</p>
</main></body></html>""")
