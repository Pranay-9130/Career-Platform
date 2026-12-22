"""Admin feature toggles and upload limits, with safe defaults when nothing is saved."""
from typing import Dict, List

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.project_categories import PROJECT_CATEGORIES
from app.core.config import settings as runtime_settings
from app.models.platform_settings import PlatformSettings

SETTINGS_KEY = "general"
SURVIVAL_TOOLS = ("attendance", "cgpa", "placement-eligibility", "salary", "marks")
RESUME_FORMATS = ("classic", "modern", "technical")
# What students see for each format unless the admin renames it. Matches the builder's own text.
DEFAULT_FORMAT_DETAILS = {
    "classic": ("Classic ATS", "Single column, serif type, no graphics. Reads cleanly in any ATS."),
    "modern": ("Modern Professional", "Sans serif with blue section headings and clear structure."),
    "technical": ("Technical", "Puts skills, projects, internships and certifications first."),
}
FORMAT_NAME_CHARS = (2, 40)
MAX_FORMAT_DESCRIPTION_CHARS = 200
# Hard caps from the upload code; settings can only lower them.
MAX_PROJECT_ZIP_MB = 50
MAX_PROJECT_IMAGE_MB = 5
DEFAULT_GRADING_SCALES = (10.0, 4.0)
MAX_GRADING_SCALES = 4
MAX_CATEGORIES = 40


class UploadLimits(BaseModel):
    project_zip_mb: int = Field(MAX_PROJECT_ZIP_MB, ge=1, le=MAX_PROJECT_ZIP_MB)
    project_image_mb: int = Field(MAX_PROJECT_IMAGE_MB, ge=1, le=MAX_PROJECT_IMAGE_MB)


class FormatDetail(BaseModel):
    name: str
    description: str = ""


def _default_format_details() -> Dict[str, FormatDetail]:
    return {f: FormatDetail(name=n, description=d) for f, (n, d) in DEFAULT_FORMAT_DETAILS.items()}


def _pilot_default():
    return runtime_settings.ENVIRONMENT.strip().lower() not in {"production", "prod", "release"}


class GeneralSettings(BaseModel):
    adaptive_career_discovery: bool = Field(default_factory=_pilot_default)
    interactive_preparation: bool = Field(default_factory=_pilot_default)
    ai_interview_feedback: bool = False
    isolated_coding_practice: bool = False
    voice_interviews: bool = False
    preparation_email_reminders: bool = False
    survival_tools: Dict[str, bool] = Field(default_factory=lambda: {t: True for t in SURVIVAL_TOOLS})
    resume_formats: List[str] = Field(default_factory=lambda: list(RESUME_FORMATS))
    resume_format_details: Dict[str, FormatDetail] = Field(default_factory=_default_format_details)
    upload_limits: UploadLimits = Field(default_factory=UploadLimits)
    # Maximum grade point of each scale the SGPA and CGPA calculators offer, first one preselected.
    grading_scales: List[float] = Field(default_factory=lambda: list(DEFAULT_GRADING_SCALES))
    # Categories a project can be filed under; projects keep a category that is later removed.
    project_categories: List[str] = Field(default_factory=lambda: list(PROJECT_CATEGORIES))

    @field_validator("project_categories")
    @classmethod
    def valid_categories(cls, value):
        names = [" ".join(str(v).split()) for v in value]
        if not 1 <= len(names) <= MAX_CATEGORIES:
            raise ValueError(f"Keep between 1 and {MAX_CATEGORIES} categories.")
        if any(not 2 <= len(n) <= 60 for n in names):
            raise ValueError("Each category name must be 2 to 60 characters.")
        if len({n.lower() for n in names}) != len(names):
            raise ValueError("Category names must be different from each other.")
        return names

    @field_validator("grading_scales")
    @classmethod
    def valid_scales(cls, value):
        if not 1 <= len(value) <= MAX_GRADING_SCALES:
            raise ValueError(f"Offer between 1 and {MAX_GRADING_SCALES} grading scales.")
        scales = [float(v) for v in value]
        if any(not 1 <= v <= 100 for v in scales):
            raise ValueError("Each grading scale must be between 1 and 100.")
        if len(set(scales)) != len(scales):
            raise ValueError("Grading scales must be different from each other.")
        return scales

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

    @field_validator("resume_format_details")
    @classmethod
    def valid_format_details(cls, value):
        unknown = set(value) - set(RESUME_FORMATS)
        if unknown:
            raise ValueError(f"Unknown formats: {', '.join(sorted(unknown))}")
        low, high = FORMAT_NAME_CHARS
        details = {}
        for fmt in RESUME_FORMATS:
            default_name, default_description = DEFAULT_FORMAT_DETAILS[fmt]
            given = value.get(fmt)
            name = " ".join((given.name if given else default_name).split())
            description = " ".join((given.description if given else "").split())
            if not low <= len(name) <= high:
                raise ValueError(f"Each format name must be {low} to {high} characters.")
            if len(description) > MAX_FORMAT_DESCRIPTION_CHARS:
                raise ValueError(f"Each format description must be {MAX_FORMAT_DESCRIPTION_CHARS} characters or fewer.")
            details[fmt] = FormatDetail(name=name, description=description or default_description)
        if len({d.name.lower() for d in details.values()}) != len(details):
            raise ValueError("Format names must be different from each other.")
        return details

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
