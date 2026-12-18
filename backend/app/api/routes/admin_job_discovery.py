"""Admin job discovery: fetch listings from Jooble and Youth4work, review, publish."""
from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.job_discovery import DiscoveredJob
from app.models.user import User, UserRole
from app.services import job_discovery as discovery
from app.services.admin_audit import audit_admin_writes

require_admin = require_role(UserRole.ADMIN)
router = APIRouter(
    prefix="/admin/job-discovery",
    tags=["Admin job discovery"],
    dependencies=[Depends(require_admin), Depends(audit_admin_writes, scope="function")],
)


class FetchBody(BaseModel):
    source: Literal["jooble", "youth4work"]
    keywords: str = Field(default="", max_length=200)
    location: str = Field(default="", max_length=150)
    job_type: Optional[Literal["full-time", "part-time", "internship", "work-from-home"]] = None
    page: int = Field(default=1, ge=1, le=50)


class EditBody(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    company_name: Optional[str] = Field(default=None, max_length=200)
    location: Optional[str] = Field(default=None, max_length=150)
    job_type: Optional[Literal["Full-time", "Part-time", "Internship", "Contract"]] = None
    work_mode: Optional[Literal["Remote", "Hybrid", "Onsite"]] = None
    salary: Optional[str] = Field(default=None, max_length=100)
    experience: Optional[str] = Field(default=None, max_length=100)
    summary: Optional[str] = Field(default=None, max_length=8000)
    apply_url: Optional[str] = Field(default=None, max_length=500)


class DecisionBody(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)
    skip_link_check: bool = False


class ListingRead(BaseModel):
    id: UUID
    source: str
    source_id: str
    title: str
    company_name: Optional[str]
    location: Optional[str]
    job_type: Optional[str]
    work_mode: Optional[str]
    salary: Optional[str]
    experience: Optional[str]
    skills: list
    summary: Optional[str]
    apply_url: str
    posted_at: Optional[datetime]
    status: str
    reason: Optional[str]
    job_id: Optional[UUID]
    created_at: datetime

    model_config = {"from_attributes": True}


class ListingPage(BaseModel):
    items: List[ListingRead]
    total: int
    counts: dict


@router.get("/usage")
async def get_usage(db: AsyncSession = Depends(get_db)):
    return await discovery.usage(db)


@router.post("/fetch")
async def fetch_listings(body: FetchBody, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    return await discovery.fetch(db, admin, body.source, body.keywords, body.location, body.job_type, body.page)


@router.get("", response_model=ListingPage)
async def list_listings(
    status_filter: Literal["pending", "approved", "rejected", "archived"] = Query("pending", alias="status"),
    source: Optional[Literal["jooble", "youth4work"]] = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    conditions = [DiscoveredJob.status == status_filter]
    if source:
        conditions.append(DiscoveredJob.source == source)
    total = (await db.execute(select(func.count(DiscoveredJob.id)).where(*conditions))).scalar_one()
    rows = (await db.execute(
        select(DiscoveredJob).where(*conditions).order_by(DiscoveredJob.created_at.desc()).limit(limit).offset(offset)
    )).scalars().all()
    counts = dict((await db.execute(select(DiscoveredJob.status, func.count(DiscoveredJob.id)).group_by(DiscoveredJob.status))).all())
    return ListingPage(items=rows, total=total, counts=counts)


@router.patch("/{item_id}", response_model=ListingRead)
async def edit_listing(item_id: UUID, body: EditBody, db: AsyncSession = Depends(get_db)):
    row = await discovery.get(db, item_id)
    discovery.edit(row, body.model_dump(exclude_unset=True))
    await db.commit()
    await db.refresh(row)
    return row


@router.post("/{item_id}/approve", response_model=ListingRead)
async def approve_listing(item_id: UUID, body: DecisionBody, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    row = await discovery.get(db, item_id)
    await discovery.approve(db, row, admin, skip_link_check=body.skip_link_check)
    await db.refresh(row)
    return row


@router.post("/{item_id}/reject", response_model=ListingRead)
async def reject_listing(item_id: UUID, body: DecisionBody, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    row = await discovery.get(db, item_id)
    await discovery.reject(db, row, admin, body.reason)
    await db.refresh(row)
    return row


@router.post("/{item_id}/archive", response_model=ListingRead)
async def archive_listing(item_id: UUID, body: DecisionBody, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)):
    row = await discovery.get(db, item_id)
    await discovery.archive(db, row, admin, body.reason)
    await db.refresh(row)
    return row
