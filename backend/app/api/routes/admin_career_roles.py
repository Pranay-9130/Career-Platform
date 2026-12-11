"""Admins edit the career roles students target in Skill Intelligence and Career Discovery.

Built-in roles can be edited, hidden and reset; custom roles can be added, edited, hidden and deleted.
Every write carries the revision the admin loaded, so a stale edit gets a 409 instead of overwriting.
"""
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.models.skill_intelligence import StudentTargetRole
from app.models.user import UserRole
from app.services import career_roles as catalog
from app.services.admin_audit import audit_admin_writes

require_admin = require_role(UserRole.ADMIN)
router = APIRouter(
    prefix="/admin/career-roles",
    tags=["Admin career roles"],
    dependencies=[Depends(require_admin), Depends(audit_admin_writes, scope="function")],
)


class CareerRoleRead(BaseModel):
    title: str
    domain: str
    description: str
    skills: List[Dict[str, Any]]
    source: str  # "built_in" or "custom"
    edited: bool
    hidden: bool
    students: int


class CareerRoleOptions(BaseModel):
    resource_types: List[str]
    categories: List[str]
    domains: List[str]
    max_skills: int
    max_resources: int
    max_objectives: int


class CareerRolesOverview(BaseModel):
    revision: int
    roles: List[CareerRoleRead]
    options: CareerRoleOptions


async def _overview(db: AsyncSession, state: catalog.StoredRoles) -> CareerRolesOverview:
    counts = dict((await db.execute(
        select(StudentTargetRole.target_role, func.count()).group_by(StudentTargetRole.target_role)
    )).all())
    roles = catalog.build_catalog(state)
    hidden = set(state.hidden)
    return CareerRolesOverview(
        revision=state.revision,
        roles=[
            CareerRoleRead(
                title=title,
                domain=role.get("domain", ""),
                description=role.get("description", ""),
                skills=role.get("skills", []),
                source="built_in" if title in catalog.DEFAULT_ROLES else "custom",
                edited=title in state.edited,
                hidden=title in hidden,
                students=counts.get(title, 0),
            )
            for title, role in roles.items()
        ],
        options=CareerRoleOptions(
            resource_types=list(catalog.RESOURCE_TYPES),
            categories=sorted({s.get("category", "") for r in roles.values() for s in r.get("skills", [])} - {""}),
            domains=sorted({r.get("domain", "") for r in roles.values()} - {""}),
            max_skills=catalog.MAX_SKILLS,
            max_resources=catalog.MAX_RESOURCES,
            max_objectives=catalog.MAX_OBJECTIVES,
        ),
    )


def _source(state: catalog.StoredRoles, title: str) -> str:
    if title in catalog.DEFAULT_ROLES:
        return "built_in"
    if title in state.custom:
        return "custom"
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This career role does not exist. Reload the list.")


@router.get("", response_model=CareerRolesOverview)
async def list_career_roles(db: AsyncSession = Depends(get_db)):
    """Every role with its skills, whether it is built in, edited or hidden, and how many students target it."""
    return await _overview(db, await catalog.refresh_career_roles(db))


@router.post("", response_model=CareerRolesOverview, status_code=status.HTTP_201_CREATED)
async def create_career_role(payload: catalog.RoleCreate, db: AsyncSession = Depends(get_db)):
    row, state = await catalog.load_for_update(db)
    catalog.check_revision(state, payload.revision)
    existing = next((t for t in catalog.build_catalog(state) if t.lower() == payload.title.lower()), None)
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"A role called {existing} already exists.")
    if len(state.custom) >= catalog.MAX_CUSTOM_ROLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can add up to {catalog.MAX_CUSTOM_ROLES} roles of your own. Delete one you no longer need.",
        )
    after = state.model_copy(deep=True)
    after.custom[payload.title] = catalog.role_details(payload)
    return await _overview(db, await catalog.save_if_changed(db, row, state, after))


@router.put("/{title}", response_model=CareerRolesOverview)
async def update_career_role(title: str, payload: catalog.RoleUpdate, db: AsyncSession = Depends(get_db)):
    row, state = await catalog.load_for_update(db)
    source = _source(state, title)
    catalog.check_revision(state, payload.revision)
    details = catalog.role_details(payload)
    after = state.model_copy(deep=True)
    if source == "custom":
        after.custom[title] = details
    elif details == catalog.default_details(title):
        # Saved back unchanged: it is the default again, not an edit.
        after.edited.pop(title, None)
    else:
        after.edited[title] = details
    return await _overview(db, await catalog.save_if_changed(db, row, state, after))


@router.post("/{title}/visibility", response_model=CareerRolesOverview)
async def set_career_role_visibility(
    title: str, payload: catalog.VisibilityChange, db: AsyncSession = Depends(get_db)
):
    """Hidden roles are not listed or suggested, but students who already target one keep their roadmap."""
    row, state = await catalog.load_for_update(db)
    _source(state, title)
    catalog.check_revision(state, payload.revision)
    after = state.model_copy(deep=True)
    after.hidden = [t for t in after.hidden if t != title] + ([title] if payload.hidden else [])
    if payload.hidden and len(after.hidden) >= len(catalog.build_catalog(after)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Keep at least one role visible to students.")
    return await _overview(db, await catalog.save_if_changed(db, row, state, after))


@router.post("/{title}/reset", response_model=CareerRolesOverview)
async def reset_career_role(title: str, payload: catalog.RevisionOnly, db: AsyncSession = Depends(get_db)):
    row, state = await catalog.load_for_update(db)
    if _source(state, title) != "built_in":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only built-in roles have a default to go back to. Edit or delete this role instead.",
        )
    catalog.check_revision(state, payload.revision)
    after = state.model_copy(deep=True)
    after.edited.pop(title, None)
    return await _overview(db, await catalog.save_if_changed(db, row, state, after))


@router.delete("/{title}", response_model=CareerRolesOverview)
async def delete_career_role(title: str, revision: int = Query(..., ge=0), db: AsyncSession = Depends(get_db)):
    row, state = await catalog.load_for_update(db)
    if _source(state, title) != "custom":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Built-in roles cannot be deleted. Hide the role instead.",
        )
    catalog.check_revision(state, revision)
    students = (await db.execute(
        select(func.count()).select_from(StudentTargetRole).where(StudentTargetRole.target_role == title)
    )).scalar_one()
    if students:
        who = "1 student targets" if students == 1 else f"{students} students target"
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{who} this role. Hide it instead, so their roadmap keeps working.",
        )
    after = state.model_copy(deep=True)
    after.custom.pop(title, None)
    after.hidden = [t for t in after.hidden if t != title]
    return await _overview(db, await catalog.save_if_changed(db, row, state, after))
