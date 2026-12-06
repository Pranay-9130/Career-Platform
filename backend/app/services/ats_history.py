"""Saves each ATS check and keeps a bounded history per student."""
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ats_analysis import AtsAnalysis

MAX_ENTRIES_PER_USER = 50
MAX_JOB_EXCERPT = 5000
MAX_TITLE = 200


def job_excerpt(text: Optional[str]) -> Optional[str]:
    text = (text or "").strip()
    return text[:MAX_JOB_EXCERPT] or None


def target_title(text: Optional[str]) -> Optional[str]:
    """First non-empty line of the job text, without a leading "Title:" label."""
    for line in (text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.lower().startswith("title:"):
            line = line[6:].strip()
        return line[:MAX_TITLE] or None
    return None


async def record(
    db: AsyncSession,
    *,
    user_id: UUID,
    analysis_mode: str,
    score: int,
    result: dict[str, Any],
    resume_id: Optional[UUID] = None,
    resume_title: Optional[str] = None,
    job_text: Optional[str] = None,
) -> AtsAnalysis:
    entry = AtsAnalysis(
        user_id=user_id,
        resume_id=resume_id,
        analysis_mode=analysis_mode,
        score=int(score),
        resume_title=(resume_title or "").strip()[:MAX_TITLE] or None,
        target_title=target_title(job_text),
        job_excerpt=job_excerpt(job_text),
        result=result,
    )
    db.add(entry)
    await db.flush()
    await trim(db, user_id)
    return entry


async def trim(db: AsyncSession, user_id: UUID) -> None:
    keep = (
        select(AtsAnalysis.id)
        .where(AtsAnalysis.user_id == user_id)
        .order_by(AtsAnalysis.created_at.desc(), AtsAnalysis.id.desc())
        .limit(MAX_ENTRIES_PER_USER)
    )
    keep_ids = (await db.execute(keep)).scalars().all()
    await db.execute(
        delete(AtsAnalysis).where(AtsAnalysis.user_id == user_id, AtsAnalysis.id.not_in(keep_ids))
    )
