"""
Request and response schemas for the student resume builder.

Write schemas enforce length and count limits so a single resume stays a
reasonable size. Read schemas are plain so older rows created before these
limits still load.
"""
from datetime import datetime
from typing import Any, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator
from typing_extensions import Annotated

MAX_RESUMES_PER_USER = 20

SectionKey = Literal[
    "summary",
    "education",
    "experience",
    "internships",
    "projects",
    "skills",
    "certifications",
    "achievements",
]


def _none_to_empty(value: Any) -> Any:
    return "" if value is None else value


def _text(max_length: int):
    return Annotated[
        str,
        BeforeValidator(_none_to_empty),
        StringConstraints(strip_whitespace=False, max_length=max_length),
    ]


Short = _text(200)
Long = _text(1000)
Bullet = _text(500)


class _Model(BaseModel):
    model_config = ConfigDict(extra="ignore")


class PersonalInfoIn(_Model):
    full_name: _text(120) = ""
    headline: _text(160) = ""
    email: _text(254) = ""
    phone: _text(40) = ""
    location: _text(120) = ""
    linkedin: _text(300) = ""
    github: _text(300) = ""
    portfolio: _text(300) = ""


class EducationIn(_Model):
    id: _text(64) = ""
    institution: Short = ""
    degree: Short = ""
    location: _text(120) = ""
    start_date: _text(40) = ""
    end_date: _text(40) = ""
    gpa: _text(20) = ""
    highlights: Long = ""


class ExperienceIn(_Model):
    id: _text(64) = ""
    role: Short = ""
    company: Short = ""
    location: _text(120) = ""
    start_date: _text(40) = ""
    end_date: _text(40) = ""
    current: bool = False
    bullets: List[Bullet] = Field(default_factory=list, max_length=12)


class AchievementIn(_Model):
    id: _text(64) = ""
    title: Short = ""
    date: _text(40) = ""
    details: _text(1000) = ""


class ProjectIn(_Model):
    id: _text(64) = ""
    name: Short = ""
    tech_stack: _text(300) = ""
    link: _text(300) = ""
    bullets: List[Bullet] = Field(default_factory=list, max_length=12)


class CertificationIn(_Model):
    id: _text(64) = ""
    name: Short = ""
    issuer: Short = ""
    date: _text(40) = ""
    link: _text(300) = ""


TemplateId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{1,50}$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class ResumeBuilderUpdate(_Model):
    """Partial update. Only the fields sent are changed."""

    title: Optional[Title] = None
    template_id: Optional[TemplateId] = None
    personal_info: Optional[PersonalInfoIn] = None
    summary: Optional[_text(3000)] = None
    education: Optional[List[EducationIn]] = Field(None, max_length=10)
    experience: Optional[List[ExperienceIn]] = Field(None, max_length=20)
    internships: Optional[List[ExperienceIn]] = Field(None, max_length=20)
    projects: Optional[List[ProjectIn]] = Field(None, max_length=20)
    skills: Optional[List[_text(60)]] = Field(None, max_length=100)
    certifications: Optional[List[CertificationIn]] = Field(None, max_length=30)
    achievements: Optional[List[AchievementIn]] = Field(None, max_length=30)
    section_order: Optional[List[SectionKey]] = Field(None, max_length=8)

    @field_validator("skills")
    @classmethod
    def _drop_blank_skills(cls, value):
        if value is None:
            return value
        return [s.strip() for s in value if s and s.strip()]


class ResumeBuilderCreate(ResumeBuilderUpdate):
    title: Title = "Untitled resume"
    template_id: TemplateId = "classic"


class ResumeBuilderRead(BaseModel):
    id: UUID
    title: str
    template_id: str
    personal_info: dict
    summary: str
    education: List[dict]
    experience: List[dict]
    internships: List[dict]
    projects: List[dict]
    skills: List[str]
    certifications: List[dict]
    achievements: List[dict]
    section_order: List[str]
    is_primary: bool
    latest_ats_score: Optional[int] = None
    latest_ats_date: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ResumeBuilderSummary(BaseModel):
    id: UUID
    title: str
    template_id: str
    is_primary: bool
    latest_ats_score: Optional[int] = None
    created_at: datetime
    updated_at: datetime


class ResumeBuilderList(BaseModel):
    items: List[ResumeBuilderSummary]
    total: int
    limit: int = MAX_RESUMES_PER_USER


class ImportedProject(BaseModel):
    id: UUID
    name: str
    tech_stack: str
    link: str
    bullets: List[str]
    status: str


class ResumeImportData(BaseModel):
    personal_info: dict
    summary: str
    education: List[dict]
    skills: List[str]
    projects: List[ImportedProject]
