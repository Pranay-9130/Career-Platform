"""The career roles students can target, with the admin's changes on top of the built-in catalog.

The built-in roles stay in code (CURATED_ROLES as shipped). Admin edits, custom roles and hidden roles are stored
in one platform setting and folded into CURATED_ROLES in place, so every existing reader of that dict sees them.
A hidden role stays in the dict, so students who already target it keep their roadmap, but it is no longer listed
or suggested.
"""
import copy
import json
import logging
import re
import time
from typing import Annotated, Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

from fastapi import Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.platform_settings import PlatformSettings
from app.services.skill_intelligence import CURATED_ROLES, HIDDEN_ROLES

logger = logging.getLogger(__name__)

SETTINGS_KEY = "career_roles"
# The shipped catalog, copied before any admin change is applied.
DEFAULT_ROLES: Dict[str, Dict[str, Any]] = copy.deepcopy(CURATED_ROLES)
RESOURCE_TYPES = ("Documentation", "Tutorial", "Guide", "Course")
MAX_SKILLS = 30
MAX_RESOURCES = 6
MAX_OBJECTIVES = 8
MAX_PREREQUISITES = 10
MAX_CUSTOM_ROLES = 40
MAX_STORED_BYTES = 1_000_000
REFRESH_SECONDS = 60
# The student role picker uses "Other" for a role typed in by hand, so no listed role may be called that.
RESERVED_TITLES = {"other"}

_now = time.monotonic
# Revision applied to CURATED_ROLES in this process, and when the stored setting was last read.
_loaded: Dict[str, Any] = {"revision": None, "checked_at": None}
STALE_EDIT = "Someone else changed the career roles while you were editing. Reload and try again."


def _tidy(value: Any) -> Any:
    """Trim text, turn control characters and runs of spaces into one space, and drop blank list entries."""
    if isinstance(value, str):
        return " ".join(re.sub(r"[\x00-\x1f\x7f]", " ", value).split())
    if isinstance(value, list):
        return [item for item in (_tidy(v) for v in value) if item != ""]
    return value


class _Tidy(BaseModel):
    model_config = ConfigDict(extra="ignore")

    @field_validator("*", mode="before")
    @classmethod
    def _tidy_text(cls, value: Any) -> Any:
        return _tidy(value)


class RoleResource(_Tidy):
    title: str = Field(min_length=2, max_length=120)
    url: str = Field(max_length=500)
    resource_type: str = "Documentation"

    @field_validator("url")
    @classmethod
    def _web_link(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.netloc or " " in value:
            raise ValueError("Use a full web link that starts with http:// or https://.")
        return value

    @field_validator("resource_type")
    @classmethod
    def _known_type(cls, value: str) -> str:
        if value not in RESOURCE_TYPES:
            raise ValueError(f"Pick one of: {', '.join(RESOURCE_TYPES)}.")
        return value


class RoleSkill(_Tidy):
    name: str = Field(min_length=1, max_length=60)
    category: str = Field(min_length=2, max_length=40)
    is_essential: bool = True
    learning_stage: int = Field(default=1, ge=1, le=4)
    estimated_duration: str = Field(default="1-2 weeks", min_length=1, max_length=30)
    why_it_matters: str = Field(default="", max_length=300)
    learning_objectives: List[Annotated[str, Field(max_length=200)]] = Field(
        default_factory=list, max_length=MAX_OBJECTIVES)
    practice_exercise: str = Field(default="", max_length=300)
    prerequisites: List[Annotated[str, Field(max_length=60)]] = Field(
        default_factory=list, max_length=MAX_PREREQUISITES)
    resources: List[RoleResource] = Field(default_factory=list, max_length=MAX_RESOURCES)

    @model_validator(mode="after")
    def _distinct_prerequisites(self) -> "RoleSkill":
        own = self.name.lower()
        kept: Dict[str, str] = {}
        for name in self.prerequisites:
            if name.lower() == own:
                raise ValueError(f"{self.name} cannot be its own prerequisite.")
            kept.setdefault(name.lower(), name)
        self.prerequisites = list(kept.values())
        return self


class RoleDetails(_Tidy):
    domain: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=10, max_length=300)
    skills: List[RoleSkill] = Field(min_length=1, max_length=MAX_SKILLS)

    @model_validator(mode="after")
    def _distinct_skills(self) -> "RoleDetails":
        seen = set()
        for skill in self.skills:
            if skill.name.lower() in seen:
                raise ValueError(f"{skill.name} is listed twice. Keep one.")
            seen.add(skill.name.lower())
        return self


class RoleCreate(RoleDetails):
    title: str = Field(min_length=2, max_length=80)
    revision: int = Field(ge=0)

    @field_validator("title")
    @classmethod
    def _plain_title(cls, value: str) -> str:
        if not re.search(r"[^\W\d_]", value):
            raise ValueError("Use a title with letters, for example Product Analyst.")
        if "/" in value or "\\" in value:
            raise ValueError("Leave out slashes, for example UI and UX Designer.")
        if value.lower() in RESERVED_TITLES:
            raise ValueError("Other is kept for roles students type in themselves. Pick another title.")
        return value


class RoleUpdate(RoleDetails):
    revision: int = Field(ge=0)


class VisibilityChange(BaseModel):
    revision: int = Field(ge=0)
    hidden: bool


class RevisionOnly(BaseModel):
    revision: int = Field(ge=0)


class StoredRoles(BaseModel):
    """What the platform setting holds. Roles are stored already validated by RoleDetails."""
    revision: int = 0
    edited: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    custom: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    hidden: List[str] = Field(default_factory=list)

    def content(self) -> Dict[str, Any]:
        return self.model_dump(exclude={"revision"})


def role_details(role: RoleDetails) -> Dict[str, Any]:
    return role.model_dump(include={"domain", "description", "skills"})


def _valid_role(role: Any, title: Any) -> Optional[Dict[str, Any]]:
    try:
        return role_details(RoleDetails.model_validate(role))
    except ValidationError:
        logger.warning("Skipping saved career role %r because it no longer validates.", title)
        return None


def default_details(title: str) -> Dict[str, Any]:
    """A built-in role in the same normalized shape an admin save produces, to tell real edits apart."""
    return role_details(RoleDetails.model_validate(DEFAULT_ROLES[title]))


def parse_stored(value: Any) -> StoredRoles:
    """Read the stored setting. Anything that no longer validates is skipped rather than breaking the catalog."""
    raw = value if isinstance(value, dict) else {}
    revision = raw.get("revision")
    edited, custom = {}, {}
    for title, role in (raw.get("edited") if isinstance(raw.get("edited"), dict) else {}).items():
        if title in DEFAULT_ROLES and (details := _valid_role(role, title)) is not None:
            edited[title] = details
    taken = {title.lower() for title in DEFAULT_ROLES}
    for title, role in (raw.get("custom") if isinstance(raw.get("custom"), dict) else {}).items():
        if isinstance(title, str) and title.lower() not in taken and (details := _valid_role(role, title)) is not None:
            custom[title] = details
            taken.add(title.lower())
    known = set(DEFAULT_ROLES) | set(custom)
    hidden = raw.get("hidden") if isinstance(raw.get("hidden"), list) else []
    return StoredRoles(
        revision=revision if isinstance(revision, int) and revision >= 0 else 0,
        edited=edited,
        custom=custom,
        hidden=list(dict.fromkeys(t for t in hidden if isinstance(t, str) and t in known)),
    )


def build_catalog(state: StoredRoles) -> Dict[str, Dict[str, Any]]:
    """Built-in roles in their shipped order (edited where the admin changed them), then custom roles."""
    catalog = {title: copy.deepcopy(state.edited.get(title, role)) for title, role in DEFAULT_ROLES.items()}
    for title, role in state.custom.items():
        catalog.setdefault(title, copy.deepcopy(role))
    return catalog


def _apply(state: StoredRoles) -> None:
    """Swap the live catalog to this state without ever emptying it, so readers never miss a built-in role."""
    catalog = build_catalog(state)
    for title in [t for t in CURATED_ROLES if t not in catalog]:
        CURATED_ROLES.pop(title, None)
    CURATED_ROLES.update(catalog)
    hidden = set(state.hidden) & set(catalog)
    HIDDEN_ROLES.intersection_update(hidden)
    HIDDEN_ROLES.update(hidden)
    _loaded["revision"] = state.revision
    _loaded["checked_at"] = _now()


def reset_to_defaults() -> None:
    """Back to the shipped catalog, and forget what was loaded. Used by tests."""
    _apply(StoredRoles())
    _loaded["revision"] = None
    _loaded["checked_at"] = None


async def _read_row(db: AsyncSession, lock: bool = False) -> Optional[PlatformSettings]:
    stmt = select(PlatformSettings).where(PlatformSettings.key == SETTINGS_KEY)
    if lock:
        stmt = stmt.with_for_update()
    return (await db.execute(stmt.execution_options(populate_existing=True))).scalar_one_or_none()


async def refresh_career_roles(db: AsyncSession) -> StoredRoles:
    """Read the saved changes and apply them to the live catalog."""
    row = await _read_row(db)
    state = parse_stored(row.value if row else None)
    _apply(state)
    return state


async def ensure_fresh(db: AsyncSession) -> None:
    """Pick up changes another server process saved, reading the setting at most once a minute."""
    checked_at = _loaded["checked_at"]
    if checked_at is not None and _now() - checked_at < REFRESH_SECONDS:
        return
    _loaded["checked_at"] = _now()
    try:
        row = await _read_row(db)
    except Exception:
        logger.warning("Could not read the career roles setting; keeping the current list.", exc_info=True)
        await db.rollback()
        return
    state = parse_stored(row.value if row else None)
    if state.revision != _loaded["revision"]:
        _apply(state)


async def keep_career_roles_fresh(db: AsyncSession = Depends(get_db)) -> None:
    """Router dependency for the student pages that read the role catalog."""
    await ensure_fresh(db)


async def load_for_update(db: AsyncSession) -> Tuple[Optional[PlatformSettings], StoredRoles]:
    """The stored row, locked until commit, so two admin saves cannot both pass the revision check."""
    row = await _read_row(db, lock=True)
    return row, parse_stored(row.value if row else None)


def check_revision(state: StoredRoles, revision: int) -> None:
    if revision != state.revision:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_EDIT)


async def save_if_changed(
    db: AsyncSession, row: Optional[PlatformSettings], before: StoredRoles, after: StoredRoles
) -> StoredRoles:
    """Store the new state under the next revision and apply it. A change that changes nothing is not saved."""
    if after.content() == before.content():
        # Commit, not rollback, to release the row lock: a rollback would expire the signed-in admin's row.
        await db.commit()
        return before
    data = {**after.content(), "revision": before.revision + 1}
    if len(json.dumps(data, ensure_ascii=False).encode("utf-8")) > MAX_STORED_BYTES:
        raise HTTPException(
            status_code=422,
            detail="Career roles data is too large. Remove some roles, skills or resources first.",
        )
    if row is None:
        db.add(PlatformSettings(key=SETTINGS_KEY, value=data))
    else:
        row.value = data
    try:
        await db.commit()
    except IntegrityError:
        # Two first-ever saves at once: the other one created the row.
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_EDIT)
    saved = StoredRoles.model_validate(data)
    _apply(saved)
    return saved
