"""Admin feature toggles and upload limits, with safe defaults when nothing is saved."""
from typing import Dict, List

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.platform_settings import PlatformSettings

SETTINGS_KEY = "general"
SURVIVAL_TOOLS = ("attendance", "cgpa", "placement-eligibility", "salary", "marks")
RESUME_FORMATS = ("classic", "modern", "technical")
# Hard caps from the upload code; settings can only lower them.
MAX_PROJECT_ZIP_MB = 50
MAX_PROJECT_IMAGE_MB = 5


class UploadLimits(BaseModel):
    project_zip_mb: int = Field(MAX_PROJECT_ZIP_MB, ge=1, le=MAX_PROJECT_ZIP_MB)
    project_image_mb: int = Field(MAX_PROJECT_IMAGE_MB, ge=1, le=MAX_PROJECT_IMAGE_MB)


class GeneralSettings(BaseModel):
    survival_tools: Dict[str, bool] = Field(default_factory=lambda: {t: True for t in SURVIVAL_TOOLS})
    resume_formats: List[str] = Field(default_factory=lambda: list(RESUME_FORMATS))
    upload_limits: UploadLimits = Field(default_factory=UploadLimits)

    @field_validator("survival_tools")
    @classmethod
    def known_tools(cls, value):
        unknown = set(value) - set(SURVIVAL_TOOLS)
        if unknown:
            raise ValueError(f"Unknown tools: {', '.join(sorted(unknown))}")
        tools = {t: bool(value.get(t, True)) for t in SURVIVAL_TOOLS}
        if not any(tools.values()):
            raise ValueError("Keep at least one survival kit tool on.")
        return tools

    @field_validator("resume_formats")
    @classmethod
    def known_formats(cls, value):
        if not value:
            raise ValueError("Keep at least one resume format.")
        unknown = set(value) - set(RESUME_FORMATS)
        if unknown:
            raise ValueError(f"Unknown formats: {', '.join(sorted(unknown))}")
        return [f for f in RESUME_FORMATS if f in value]


async def load_settings(db: AsyncSession) -> GeneralSettings:
    row = (await db.execute(select(PlatformSettings).where(PlatformSettings.key == SETTINGS_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value, dict):
        return GeneralSettings()
    try:
        return GeneralSettings.model_validate(row.value)
    except ValueError:
        # A stored value that no longer validates falls back to defaults rather than breaking uploads.
        return GeneralSettings()


async def save_settings(db: AsyncSession, settings: GeneralSettings) -> GeneralSettings:
    row = (await db.execute(select(PlatformSettings).where(PlatformSettings.key == SETTINGS_KEY))).scalar_one_or_none()
    data = settings.model_dump()
    if row is None:
        db.add(PlatformSettings(key=SETTINGS_KEY, value=data))
    else:
        row.value = data
    await db.commit()
    return settings


async def check_upload_size(db: AsyncSession, size_bytes: int, kind: str) -> None:
    """Raise 400 when an upload is over the admin limit (the hard cap is checked elsewhere)."""
    limits = (await load_settings(db)).upload_limits
    limit_mb = limits.project_zip_mb if kind == "zip" else limits.project_image_mb
    if size_bytes > limit_mb * 1024 * 1024:
        label = "ZIP file" if kind == "zip" else "Image"
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"{label} exceeds the {limit_mb} MB upload limit.")


async def check_resume_format(db: AsyncSession, template_id: str) -> None:
    if template_id not in (await load_settings(db)).resume_formats:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This resume format is turned off. Pick another one.")
