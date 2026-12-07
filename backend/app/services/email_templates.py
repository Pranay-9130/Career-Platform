"""Admin-editable text of the project decision emails, stored with the platform settings."""
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.platform_settings import PlatformSettings

TEMPLATES_KEY = "email_templates"
DEFAULT_INTRO = "Hello {name}, your project submission has been reviewed by the platform moderation team."


class ModerationTemplate(BaseModel):
    """Subject and opening line. {name} and {project} are filled in when sending."""

    subject: str = Field(min_length=1, max_length=150)
    intro: str = Field(min_length=1, max_length=600)

    @field_validator("subject")
    @classmethod
    def one_line(cls, value):
        if "\n" in value or "\r" in value:
            raise ValueError("The subject must be a single line.")
        return value.strip()


class EmailTemplates(BaseModel):
    approve: ModerationTemplate = ModerationTemplate(
        subject="Project Submission Update: {project} [Approved & Published]", intro=DEFAULT_INTRO
    )
    reject: ModerationTemplate = ModerationTemplate(
        subject="Project Submission Update: {project} [Submission Rejected]", intro=DEFAULT_INTRO
    )
    request_changes: ModerationTemplate = ModerationTemplate(
        subject="Project Submission Update: {project} [Revisions Requested]", intro=DEFAULT_INTRO
    )

    def for_action(self, action: str):
        return getattr(self, action, None) if action in ("approve", "reject", "request_changes") else None


def fill(text: str, name: str, project: str) -> str:
    """Replace only {name} and {project}; any other braces stay as typed."""
    return text.replace("{name}", name).replace("{project}", project)


async def load_templates(db: AsyncSession) -> EmailTemplates:
    row = (await db.execute(select(PlatformSettings).where(PlatformSettings.key == TEMPLATES_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value, dict):
        return EmailTemplates()
    try:
        return EmailTemplates.model_validate(row.value)
    except ValueError:
        return EmailTemplates()


async def save_templates(db: AsyncSession, templates: EmailTemplates) -> EmailTemplates:
    row = (await db.execute(select(PlatformSettings).where(PlatformSettings.key == TEMPLATES_KEY))).scalar_one_or_none()
    data = templates.model_dump()
    if row is None:
        db.add(PlatformSettings(key=TEMPLATES_KEY, value=data))
    else:
        row.value = data
    await db.commit()
    return templates
