"""Public read of feature toggles and limits; admin read and update."""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.user import UserRole
from app.services.admin_audit import audit_admin_writes
from app.services.platform_settings import GeneralSettings, load_settings, save_settings

router = APIRouter(prefix="/settings", tags=["Settings"])

admin_router = APIRouter(
    prefix="/admin/settings",
    tags=["Admin settings"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


@router.get("", response_model=GeneralSettings)
async def read_public_settings(db: AsyncSession = Depends(get_db)):
    return await load_settings(db)


@admin_router.get("", response_model=GeneralSettings)
async def read_admin_settings(db: AsyncSession = Depends(get_db)):
    return await load_settings(db)


@admin_router.put("", response_model=GeneralSettings)
async def update_admin_settings(payload: GeneralSettings, db: AsyncSession = Depends(get_db)):
    return await save_settings(db, payload)
