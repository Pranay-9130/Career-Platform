"""A student's saved ATS checks."""
from datetime import datetime
from typing import Any, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.database import get_db
from app.models.ats_analysis import AtsAnalysis
from app.models.user import User

router = APIRouter(prefix="/resumes/ats-history", tags=["ATS History"])


class AtsHistoryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    analysis_mode: str
    score: int
    resume_id: Optional[UUID] = None
    resume_title: Optional[str] = None
    target_title: Optional[str] = None
    created_at: datetime


class AtsHistoryDetail(AtsHistoryItem):
    job_excerpt: Optional[str] = None
    result: dict[str, Any]


class AtsHistoryList(BaseModel):
    items: List[AtsHistoryItem]
    total: int


async def _own_entry(db: AsyncSession, entry_id: UUID, user: User) -> AtsAnalysis:
    entry = (await db.execute(
        select(AtsAnalysis).where(AtsAnalysis.id == entry_id, AtsAnalysis.user_id == user.id)
    )).scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ATS check not found")
    return entry


@router.get("", response_model=AtsHistoryList)
async def list_ats_history(
    resume_id: Optional[UUID] = None,
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    where = [AtsAnalysis.user_id == current_user.id]
    if resume_id:
        where.append(AtsAnalysis.resume_id == resume_id)
    total = (await db.execute(select(func.count()).select_from(AtsAnalysis).where(*where))).scalar_one()
    rows = (await db.execute(
        select(AtsAnalysis).where(*where)
        .order_by(AtsAnalysis.created_at.desc(), AtsAnalysis.id.desc())
        .limit(limit).offset(offset)
    )).scalars().all()
    return AtsHistoryList(items=[AtsHistoryItem.model_validate(r) for r in rows], total=total)


@router.get("/{entry_id}", response_model=AtsHistoryDetail)
async def get_ats_history_entry(
    entry_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return AtsHistoryDetail.model_validate(await _own_entry(db, entry_id, current_user))


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_ats_history_entry(
    entry_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    entry = await _own_entry(db, entry_id, current_user)
    await db.execute(delete(AtsAnalysis).where(AtsAnalysis.id == entry.id))
    await db.commit()
