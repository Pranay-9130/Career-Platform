"""Admin read and update of the project decision email templates."""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.user import UserRole
from app.services.admin_audit import audit_admin_writes
from app.services.email_templates import EmailTemplates, load_templates, save_templates

router = APIRouter(
    prefix="/admin/email-templates",
    tags=["Admin email templates"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


@router.get("", response_model=EmailTemplates)
async def read_templates(db: AsyncSession = Depends(get_db)):
    return await load_templates(db)


@router.put("", response_model=EmailTemplates)
async def update_templates(payload: EmailTemplates, db: AsyncSession = Depends(get_db)):
    return await save_templates(db, payload)
