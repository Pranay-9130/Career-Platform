"""Admin user management: list, filter, enable or disable, change role, export."""
import csv
import io
from datetime import datetime, timezone
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.config import settings
from app.core.database import get_db
from app.models.auth_session import AuthSession
from app.models.project import Project
from app.models.user import User, UserRole
from app.services.admin_audit import audit_admin_writes

StatusFilter = Literal["active", "disabled", "all"]
EXPORT_LIMIT = 5000


class AdminUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    is_verified: bool
    created_at: datetime
    projects_count: int = 0
    last_seen_at: Optional[datetime] = None


class AdminUserPage(BaseModel):
    items: List[AdminUserRead]
    total: int


class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[UserRole] = None


router = APIRouter(
    prefix="/admin/users",
    tags=["Admin users"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


def _configured_admin_emails() -> set:
    emails = {str(e).strip().lower() for e in (getattr(settings, "ADMIN_EMAILS", None) or [])}
    if getattr(settings, "ADMIN_EMAIL", None):
        emails.add(settings.ADMIN_EMAIL.strip().lower())
    emails.discard("")
    return emails


def _filters(search: Optional[str], role: Optional[UserRole], status_filter: StatusFilter) -> list:
    conditions = []
    if search and search.strip():
        term = search.strip().lower()
        conditions.append(or_(
            func.lower(User.full_name).contains(term, autoescape=True),
            func.lower(User.email).contains(term, autoescape=True),
        ))
    if role is not None:
        conditions.append(User.role == role)
    if status_filter == "active":
        conditions.append(User.is_active.is_(True))
    elif status_filter == "disabled":
        conditions.append(User.is_active.is_(False))
    return conditions


async def _rows(db: AsyncSession, conditions: list, limit: int, offset: int) -> List[AdminUserRead]:
    projects = (
        select(func.count(Project.id)).where(Project.owner_id == User.id).correlate(User).scalar_subquery()
    )
    last_seen = (
        select(func.max(AuthSession.created_at)).where(AuthSession.user_id == User.id).correlate(User).scalar_subquery()
    )
    stmt = (
        select(User, projects, last_seen)
        .where(*conditions)
        .order_by(User.created_at.desc(), User.id)
        .offset(offset)
        .limit(limit)
    )
    items = []
    for user, project_count, seen in (await db.execute(stmt)).all():
        item = AdminUserRead.model_validate(user)
        item.projects_count = project_count or 0
        item.last_seen_at = seen
        items.append(item)
    return items


@router.get("", response_model=AdminUserPage)
async def list_users(
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[UserRole] = Query(None),
    status_filter: StatusFilter = Query("all", alias="status"),
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    conditions = _filters(search, role, status_filter)
    total = (await db.execute(select(func.count(User.id)).where(*conditions))).scalar() or 0
    return AdminUserPage(items=await _rows(db, conditions, limit, offset), total=total)


def _csv_cell(value) -> str:
    text = "" if value is None else str(value)
    # Stop spreadsheet apps from running a cell as a formula.
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/export")
async def export_users(
    search: Optional[str] = Query(None, max_length=100),
    role: Optional[UserRole] = Query(None),
    status_filter: StatusFilter = Query("all", alias="status"),
    db: AsyncSession = Depends(get_db),
):
    rows = await _rows(db, _filters(search, role, status_filter), EXPORT_LIMIT, 0)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Name", "Email", "Role", "Status", "Verified", "Joined", "Last seen", "Projects"])
    for u in rows:
        writer.writerow([_csv_cell(v) for v in (
            u.full_name, u.email, u.role.value, "Active" if u.is_active else "Disabled",
            "Yes" if u.is_verified else "No", u.created_at.date().isoformat(),
            u.last_seen_at.date().isoformat() if u.last_seen_at else "", u.projects_count,
        )])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="aspirepath-users-{stamp}.csv"'},
    )


@router.patch("/{user_id}", response_model=AdminUserRead)
async def update_user(
    user_id: UUID,
    payload: AdminUserUpdate,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_active_user),
):
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if payload.is_active is None and payload.role is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nothing to change.")

    removes_admin = user.role == UserRole.ADMIN and (
        payload.is_active is False or (payload.role is not None and payload.role != UserRole.ADMIN)
    )
    if user.id == current_admin.id and removes_admin:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot disable or demote your own account.")
    if removes_admin and user.email.strip().lower() in _configured_admin_emails():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account is an admin in the server settings. Change it there.",
        )

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
        if not payload.is_active:
            # Sign the account out everywhere.
            await db.execute(
                update(AuthSession)
                .where(AuthSession.user_id == user.id, AuthSession.invalidated_at.is_(None))
                .values(invalidated_at=datetime.now(timezone.utc))
            )
    await db.commit()
    rows = await _rows(db, [User.id == user.id], 1, 0)
    return rows[0]
