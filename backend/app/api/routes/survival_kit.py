"""Count College Survival Kit tool use for the admin metrics (no personal data kept)."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_optional_current_user
from app.core.database import get_db
from app.core.rate_limiter import usage_rate_limiter
from app.models.user import User
from app.services.usage_events import record_usage

router = APIRouter(prefix="/survival-kit", tags=["College Survival Kit"])

KitTool = Literal["attendance", "cgpa", "placement-eligibility", "salary", "marks"]


class KitUsage(BaseModel):
    tool: KitTool


@router.post("/usage", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(usage_rate_limiter)])
async def record_kit_usage(
    payload: KitUsage,
    db: AsyncSession = Depends(get_db),
    user: Optional[User] = Depends(get_optional_current_user),
):
    record_usage(db, "kit_tool_use", user.id if user else None, payload.tool)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
