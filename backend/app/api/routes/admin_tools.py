"""Admin action log and bulk email to students."""
import asyncio
from datetime import datetime
from typing import Any, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import AsyncSessionLocal, get_db
from app.models.admin_tools import AdminAuditLog, AdminEmailCampaign
from app.models.user import User, UserRole
from app.services import bulk_email
from app.services.admin_audit import action_label, audit_admin_writes

require_admin = require_role(UserRole.ADMIN)

router = APIRouter(
    prefix="/admin",
    tags=["Admin Tools"],
    dependencies=[Depends(require_admin), Depends(audit_admin_writes, scope="function")],
)


# ------------------------------------------------------------------ audit log

class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    admin_id: Optional[UUID] = None
    admin_email: Optional[str] = None
    action: str
    label: str = ""
    target_id: Optional[str] = None
    details: dict[str, Any] = Field(default_factory=dict)
    ip_address: Optional[str] = None
    created_at: datetime


class AuditLogPage(BaseModel):
    items: List[AuditLogItem]
    total: int


@router.get("/audit-log", response_model=AuditLogPage)
async def list_audit_log(
    action: Optional[str] = Query(None, max_length=200),
    admin_id: Optional[UUID] = None,
    target_id: Optional[str] = Query(None, max_length=200),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    where = []
    if action:
        where.append(AdminAuditLog.action == action)
    if admin_id:
        where.append(AdminAuditLog.admin_id == admin_id)
    if target_id:
        where.append(AdminAuditLog.target_id == target_id)
    total = (await db.execute(select(func.count()).select_from(AdminAuditLog).where(*where))).scalar_one()
    rows = (await db.execute(
        select(AdminAuditLog).where(*where)
        .order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
        .limit(limit).offset(offset)
    )).scalars().all()
    items = []
    for row in rows:
        item = AuditLogItem.model_validate(row)
        item.label = action_label(row.action)
        items.append(item)
    return AuditLogPage(items=items, total=total)


@router.get("/audit-log/actions")
async def list_audit_actions(db: AsyncSession = Depends(get_db)):
    """Actions that appear in the log, for the filter menu."""
    actions = (await db.execute(select(distinct(AdminAuditLog.action)).order_by(AdminAuditLog.action))).scalars().all()
    return [{"action": a, "label": action_label(a)} for a in actions]


# ------------------------------------------------------------------ bulk email

class Audience(BaseModel):
    verified_only: bool = False
    graduation_year: Optional[int] = Field(None, ge=1990, le=2100)


class PreviewRequest(BaseModel):
    audience: Audience = Field(default_factory=Audience)


class CampaignCreate(BaseModel):
    subject: str = Field(..., min_length=1, max_length=bulk_email.MAX_SUBJECT_CHARS)
    body: str = Field(..., min_length=1, max_length=bulk_email.MAX_BODY_CHARS)
    audience: Audience = Field(default_factory=Audience)


class CampaignRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    subject: str
    body: str
    audience: dict[str, Any]
    status: str
    total: int
    sent: int
    failed: int
    created_at: datetime


class CampaignPage(BaseModel):
    items: List[CampaignRead]
    total: int


_running: set[asyncio.Task] = set()


def schedule_campaign(campaign_id: UUID) -> None:
    """Send in the background so the request returns at once."""
    task = asyncio.create_task(bulk_email.run_campaign(AsyncSessionLocal, campaign_id))
    _running.add(task)
    task.add_done_callback(_running.discard)


@router.post("/emails/preview")
async def preview_email_audience(payload: PreviewRequest, db: AsyncSession = Depends(get_db)):
    audience = payload.audience.model_dump(exclude_none=True)
    return {"recipients": await bulk_email.count_recipients(db, audience)}


@router.post("/emails", response_model=CampaignRead, status_code=status.HTTP_202_ACCEPTED)
async def create_email_campaign(
    payload: CampaignCreate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if not payload.subject.strip() or not payload.body.strip():
        raise HTTPException(status_code=422, detail="Subject and message cannot be blank.")
    audience = payload.audience.model_dump(exclude_none=True)
    duplicate = await bulk_email.find_duplicate(db, payload.subject, payload.body, audience)
    if duplicate is not None:
        detail = (
            "This email is already on its way to these students."
            if duplicate.status in ("queued", "sending")
            else "This email was already sent to these students in the last "
            f"{int(bulk_email.DUPLICATE_WINDOW.total_seconds() // 60)} minutes."
        )
        raise HTTPException(status_code=409, detail=detail)
    campaign = await bulk_email.create_campaign(db, admin, payload.subject, payload.body, audience)
    if campaign.total == 0:
        await db.rollback()
        raise HTTPException(status_code=400, detail="No students match this audience.")
    await db.commit()
    schedule_campaign(campaign.id)
    return CampaignRead.model_validate(campaign)


@router.get("/emails", response_model=CampaignPage)
async def list_email_campaigns(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    total = (await db.execute(select(func.count()).select_from(AdminEmailCampaign))).scalar_one()
    rows = (await db.execute(
        select(AdminEmailCampaign)
        .order_by(AdminEmailCampaign.created_at.desc(), AdminEmailCampaign.id.desc())
        .limit(limit).offset(offset)
    )).scalars().all()
    return CampaignPage(items=[CampaignRead.model_validate(r) for r in rows], total=total)


@router.get("/emails/{campaign_id}", response_model=CampaignRead)
async def get_email_campaign(campaign_id: UUID, db: AsyncSession = Depends(get_db)):
    campaign = await db.get(AdminEmailCampaign, campaign_id)
    if campaign is None:
        raise HTTPException(status_code=404, detail="Email not found")
    return CampaignRead.model_validate(campaign)
