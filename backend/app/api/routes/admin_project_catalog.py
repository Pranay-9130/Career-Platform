"""Admin tools for live projects: feature, unpublish, republish, change category."""
from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.database import get_db
from app.services.platform_settings import load_settings
from app.models.notification import Notification
from app.models.project import Project
from app.models.user import User, UserRole
from app.services.admin_audit import audit_admin_writes

CatalogStatus = Literal["Published", "Unpublished", "all"]


class CatalogProject(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    slug: str
    domain: str
    status: str
    is_featured: bool
    views_count: int
    stars_count: int
    published_at: Optional[datetime] = None
    owner_name: Optional[str] = None


class CatalogPage(BaseModel):
    items: List[CatalogProject]
    total: int


class CatalogUpdate(BaseModel):
    is_featured: Optional[bool] = None
    status: Optional[Literal["Published", "Unpublished"]] = None
    domain: Optional[str] = Field(None, max_length=100)
    note: Optional[str] = Field(None, max_length=1000)


router = APIRouter(
    prefix="/admin/project-catalog",
    tags=["Admin project catalog"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


def _to_item(project: Project, owner_name: Optional[str]) -> CatalogProject:
    item = CatalogProject.model_validate(project)
    item.owner_name = owner_name
    return item


@router.get("", response_model=CatalogPage)
async def list_catalog(
    status_filter: CatalogStatus = Query("Published", alias="status"),
    featured: Optional[bool] = Query(None),
    domain: Optional[str] = Query(None, max_length=100),
    search: Optional[str] = Query(None, max_length=100),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    conditions = (
        [Project.status.in_(("Published", "Unpublished"))] if status_filter == "all" else [Project.status == status_filter]
    )
    if featured is not None:
        conditions.append(Project.is_featured.is_(featured))
    if domain:
        conditions.append(Project.domain == domain)
    if search and search.strip():
        term = search.strip().lower()
        conditions.append(or_(
            func.lower(Project.title).contains(term, autoescape=True),
            func.lower(Project.slug).contains(term, autoescape=True),
        ))
    total = (await db.execute(select(func.count(Project.id)).where(*conditions))).scalar() or 0
    rows = (await db.execute(
        select(Project, User.full_name)
        .outerjoin(User, User.id == Project.owner_id)
        .where(*conditions)
        .order_by(Project.is_featured.desc(), Project.published_at.desc(), Project.id)
        .offset(offset)
        .limit(limit)
    )).all()
    return CatalogPage(items=[_to_item(p, name) for p, name in rows], total=total)


@router.patch("/{project_id}", response_model=CatalogProject)
async def update_catalog_project(project_id: UUID, payload: CatalogUpdate, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, project_id)
    if project is None or project.status not in ("Published", "Unpublished"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live project not found")
    if payload.is_featured is None and payload.status is None and payload.domain is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nothing to change.")
    if payload.domain is not None and payload.domain not in (await load_settings(db)).project_categories:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Pick a category from the list.")

    new_status = payload.status or project.status
    if payload.is_featured and new_status != "Published":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only published projects can be featured.")

    if payload.status == "Unpublished" and project.status == "Published":
        project.status = "Unpublished"
        project.is_featured = False
        note = (payload.note or "").strip()
        db.add(Notification(
            user_id=project.owner_id,
            title=f"Project unpublished: {project.title}",
            message=f"An admin took '{project.title}' off the public showcase." + (f" Reason: {note}" if note else ""),
            type="WARNING",
            link_url="/my-projects",
            is_read=False,
        ))
    elif payload.status == "Published" and project.status == "Unpublished":
        project.status = "Published"
    if payload.is_featured is not None and project.status == "Published":
        project.is_featured = payload.is_featured
    if payload.domain is not None:
        project.domain = payload.domain

    await db.commit()
    owner = await db.get(User, project.owner_id) if project.owner_id else None
    return _to_item(project, owner.full_name if owner else None)
