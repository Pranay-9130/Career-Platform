from datetime import datetime
from typing import Optional, List
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.profile_links import normalize_profile_url

# Fields rendered as clickable links. Only http(s) is accepted so a stored
# "javascript:" URL can never run in a visitor's or reviewer's browser.
_LINK_FIELDS = ("github_url", "live_demo_url", "video_demo_url")


def _require_http_link(value: Optional[str]) -> Optional[str]:
    if value is None or not str(value).strip():
        return None
    normalized = normalize_profile_url(str(value))
    if normalized is None:
        raise ValueError("Links must be valid http:// or https:// URLs.")
    return normalized


def _drop_unsafe_link(value: Optional[str]) -> Optional[str]:
    if value is None or not str(value).strip():
        return None
    return normalize_profile_url(str(value))


class ProjectBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    domain: str = Field(..., max_length=100)
    short_description: Optional[str] = Field(default="", max_length=3000)
    difficulty: str = Field(default="Intermediate", max_length=30)
    estimated_duration: Optional[str] = Field(default="2-3 weeks", max_length=50)
    tech_stack: List[str] = Field(default_factory=list)
    cover_image_url: Optional[str] = None
    github_url: Optional[str] = None
    live_demo_url: Optional[str] = None
    video_demo_url: Optional[str] = None

    @field_validator(*_LINK_FIELDS)
    @classmethod
    def validate_links(cls, value):
        return _require_http_link(value)

class ProjectRead(ProjectBase):
    id: UUID
    slug: str
    owner_id: UUID
    author_name: str
    author_avatar: Optional[str] = None
    author_username: Optional[str] = None
    status: str
    reviewer_notes: Optional[str] = None
    views_count: int = 0
    stars_count: int = 0
    bookmarks_count: int = 0
    is_featured: bool = False
    is_bookmarked: bool = False
    is_starred: bool = False
    published_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    # Rows saved before link validation existed may hold unsafe values:
    # strip them on the way out instead of failing the response.
    @field_validator(*_LINK_FIELDS)
    @classmethod
    def validate_links(cls, value):
        return _drop_unsafe_link(value)

class BookmarkToggleResponse(BaseModel):
    project_id: UUID
    bookmarked: bool
    bookmarks_count: int
    message: str

class StarToggleResponse(BaseModel):
    project_id: UUID
    starred: bool
    stars_count: int
    message: str

class ProjectCommentCreate(BaseModel):
    body: str = Field(..., min_length=2, max_length=1000)

class ProjectCommentRead(BaseModel):
    id: UUID
    project_id: UUID
    user_id: UUID
    author_name: str
    author_avatar: Optional[str] = None
    body: str
    created_at: datetime
    can_delete: bool = False

class ProjectCommentListResponse(BaseModel):
    items: List[ProjectCommentRead]
    total: int

class ScreenshotItem(BaseModel):
    id: Optional[UUID] = None
    image_url: str
    caption: Optional[str] = None
    order_index: int = 0

class ContributorItem(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    role: Optional[str] = Field(default="Contributor", max_length=100)
    github_username: Optional[str] = None
    profile_username: Optional[str] = None
    avatar_url: Optional[str] = None
    email: Optional[str] = None

class ProjectCreate(ProjectBase):
    problem_statement: str = Field(default="", max_length=5000)
    objectives: Optional[str] = Field(default=None, max_length=2000)
    features: List[str] = Field(default_factory=list)
    prerequisites: Optional[str] = Field(default=None, max_length=2000)
    expected_outcome: Optional[str] = Field(default=None, max_length=2000)
    screenshots: List[ScreenshotItem] = Field(default_factory=list)
    contributors: List[ContributorItem] = Field(default_factory=list)
    zip_storage_key: Optional[str] = None
    zip_file_size_bytes: int = 0
    status: str = Field(default="Submitted", pattern="^(Draft|Submitted)$")
    # The student confirms they own the work or may share it. Required to submit, never stored as-is.
    ownership_confirmed: bool = False

class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=200)
    domain: Optional[str] = Field(None, max_length=100)
    short_description: Optional[str] = Field(None, max_length=3000)
    difficulty: Optional[str] = Field(None, max_length=30)
    estimated_duration: Optional[str] = None
    tech_stack: Optional[List[str]] = None
    problem_statement: Optional[str] = None
    objectives: Optional[str] = None
    features: Optional[List[str]] = None
    prerequisites: Optional[str] = None
    expected_outcome: Optional[str] = None
    cover_image_url: Optional[str] = None
    screenshots: Optional[List[ScreenshotItem]] = None
    contributors: Optional[List[ContributorItem]] = None
    ownership_confirmed: Optional[bool] = None
    github_url: Optional[str] = None
    live_demo_url: Optional[str] = None
    video_demo_url: Optional[str] = None
    zip_storage_key: Optional[str] = None
    zip_file_size_bytes: Optional[int] = None
    reviewer_notes: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(Draft|Submitted)$")

    @field_validator(*_LINK_FIELDS)
    @classmethod
    def validate_links(cls, value):
        return _require_http_link(value)

class ProjectDetailRead(ProjectRead):
    problem_statement: str
    objectives: Optional[str] = None
    features: List[str] = Field(default_factory=list)
    prerequisites: Optional[str] = None
    expected_outcome: Optional[str] = None
    screenshots: List[ScreenshotItem] = Field(default_factory=list)
    contributors: List[ContributorItem] = Field(default_factory=list)
    author_headline: Optional[str] = None
    author_bio: Optional[str] = None
    author_university: Optional[str] = None
    author_github: Optional[str] = None
    author_linkedin: Optional[str] = None
    author_portfolio: Optional[str] = None
    zip_download_url: Optional[str] = None
    zip_file_size_bytes: int = 0

    model_config = ConfigDict(from_attributes=True)

class FacetItem(BaseModel):
    name: str
    count: int

class ProjectFacets(BaseModel):
    domains: List[FacetItem] = Field(default_factory=list)
    difficulties: List[FacetItem] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)

class ProjectListResponse(BaseModel):
    items: List[ProjectRead]
    total: int
    page: int
    limit: int
    total_pages: int
    facets: Optional[ProjectFacets] = None
