"""Public read of feature toggles and limits; admin read and update."""
from typing import Dict

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.resume import Resume
from app.models.usage_event import UsageEvent
from app.models.user import UserRole
from app.services.admin_audit import audit_admin_writes
from app.services.platform_settings import RESUME_FORMATS, GeneralSettings, load_settings, save_settings
from app.services.resume_render import resolve_template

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


@admin_router.get("/resume-format-usage", response_model=Dict[str, Dict[str, int]])
async def resume_format_usage(db: AsyncSession = Depends(get_db)):
    """Builder resumes and file exports per format, for deciding which formats to keep."""
    usage = {f: {"resumes": 0, "pdf_exports": 0, "docx_exports": 0} for f in RESUME_FORMATS}
    resumes = await db.execute(select(Resume.template_id, func.count(Resume.id)).group_by(Resume.template_id))
    for template_id, count in resumes.all():
        bucket = usage.get(resolve_template(template_id))
        if bucket is not None:
            bucket["resumes"] += count
    exports = await db.execute(
        select(UsageEvent.subject, func.count(UsageEvent.id))
        .where(UsageEvent.kind == "resume_export")
        .group_by(UsageEvent.subject)
    )
    for subject, count in exports.all():
        fmt, _, file_type = (subject or "").partition("/")
        if fmt in usage and file_type in ("pdf", "docx"):
            usage[fmt][f"{file_type}_exports"] += count
    return usage
