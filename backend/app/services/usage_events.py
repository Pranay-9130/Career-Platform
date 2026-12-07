"""Record feature use that has no other dated row, for the admin metrics."""
from typing import Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.usage_event import USAGE_EVENT_KINDS, UsageEvent


def record_usage(db: AsyncSession, kind: str, user_id: Optional[UUID] = None, subject: Optional[str] = None) -> None:
    """Add the event to the session; the caller's commit saves it."""
    if kind not in USAGE_EVENT_KINDS:
        raise ValueError(f"Unknown usage event: {kind}")
    db.add(UsageEvent(kind=kind, user_id=user_id, subject=(subject or None) and subject[:255]))
