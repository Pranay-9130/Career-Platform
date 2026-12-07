"""Count College Survival Kit tool use for the admin metrics (no personal data kept)."""
from typing import Literal

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rate_limiter import usage_rate_limiter
from app.services.usage_events import record_usage

router = APIRouter(prefix="/survival-kit", tags=["College Survival Kit"])

KitTool = Literal["attendance", "cgpa", "placement-eligibility", "salary", "marks"]


class KitUsage(BaseModel):
    tool: KitTool


@router.post("/usage", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(usage_rate_limiter)])
async def record_kit_usage(
    payload: KitUsage,
    db: AsyncSession = Depends(get_db),
):
    # Only the tool name is kept, never who opened it or what they typed.
    record_usage(db, "kit_tool_use", None, payload.tool)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
