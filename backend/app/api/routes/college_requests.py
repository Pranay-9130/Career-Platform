"""Colleges asking to join AspirePath, and the admin review of those requests."""
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.database import get_db
from app.core.rate_limiter import account_rate_limiter
from app.models.institution import COLLEGE_REQUEST_STATUSES, CollegeRequest
from app.models.user import User, UserRole
from app.services import college_requests as requests_service
from app.services.admin_audit import audit_admin_writes

router = APIRouter(prefix="/institutions/requests", tags=["College requests"])
admin_router = APIRouter(
    prefix="/admin/institutions/requests",
    tags=["Admin college requests"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


class CollegeRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    college_name: str = Field(..., max_length=200)
    city: str = Field(..., max_length=120)
    state: Optional[str] = Field(None, max_length=120)
    website: Optional[str] = Field(None, max_length=255)
    domains: List[str] = Field(..., min_length=1, max_length=5)
    official_email: str = Field(..., max_length=255)
    designation: str = Field(..., max_length=120)
    phone: Optional[str] = Field(None, max_length=30)
    student_count: Optional[int] = None
    grading_scale: Optional[str] = Field(None, max_length=20)
    note: Optional[str] = Field(None, max_length=2000)


class CodeInput(BaseModel):
    code: str = Field(..., min_length=4, max_length=10)


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: str = Field(..., pattern="^(approve|reject)$")
    reason: Optional[str] = Field(None, max_length=1000)
    college_name: Optional[str] = Field(None, max_length=200)


class CollegeRequestRead(BaseModel):
    id: UUID
    college_name: str
    city: str
    state: Optional[str] = None
    website: Optional[str] = None
    domains: List[str]
    official_email: str
    designation: str
    phone: Optional[str] = None
    student_count: Optional[int] = None
    grading_scale: Optional[str] = None
    note: Optional[str] = None
    status: str
    reason: Optional[str] = None
    institution_id: Optional[UUID] = None
    created_at: Optional[datetime] = None
    decided_at: Optional[datetime] = None


class AdminCollegeRequest(CollegeRequestRead):
    user_name: Optional[str] = None
    user_email: Optional[str] = None


class AdminRequestPage(BaseModel):
    items: List[AdminCollegeRequest]
    total: int


def _read(row: CollegeRequest) -> dict:
    return dict(
        id=row.id, college_name=row.college_name, city=row.city, state=row.state, website=row.website,
        domains=requests_service.domain_list(row), official_email=row.institutional_email,
        designation=row.designation, phone=row.phone, student_count=row.student_count,
        grading_scale=row.grading_scale, note=row.note, status=row.status, reason=row.reason,
        institution_id=row.institution_id, created_at=row.created_at, decided_at=row.decided_at,
    )


def _not_admin(user: User) -> None:
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admins add colleges from Admin, Colleges.")


def _limit_codes(user: User) -> None:
    account_rate_limiter.check_key(f"college-code:{user.id}")


# ------------------------------------------------------------------ requester

@router.get("/me", response_model=Optional[CollegeRequestRead])
async def my_request(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    row = await requests_service.latest_request(db, user)
    return CollegeRequestRead(**_read(row)) if row else None


@router.post("", response_model=CollegeRequestRead, status_code=status.HTTP_202_ACCEPTED)
async def ask_to_add_college(
    body: CollegeRequestInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _not_admin(user)
    _limit_codes(user)
    row = await requests_service.start_request(db, user, body.model_dump())
    return CollegeRequestRead(**_read(row))


@router.post("/{request_id}/resend", response_model=CollegeRequestRead, status_code=status.HTTP_202_ACCEPTED)
async def resend_request_code(
    request_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _limit_codes(user)
    return CollegeRequestRead(**_read(await requests_service.resend_code(db, user, request_id)))


@router.post("/{request_id}/verify", response_model=CollegeRequestRead)
async def verify_request_email(
    request_id: UUID, body: CodeInput, user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return CollegeRequestRead(**_read(await requests_service.verify_code(db, user, request_id, body.code)))


@router.delete("/{request_id}", response_model=CollegeRequestRead)
async def cancel_college_request(
    request_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    return CollegeRequestRead(**_read(await requests_service.cancel_request(db, user, request_id)))


# ------------------------------------------------------------------ admin

@admin_router.get("", response_model=AdminRequestPage)
async def admin_college_requests(
    status_filter: Optional[str] = Query("pending_approval", alias="status"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    statuses = [s for s in (status_filter or "").split(",") if s in COLLEGE_REQUEST_STATUSES] or list(
        COLLEGE_REQUEST_STATUSES
    )
    where = CollegeRequest.status.in_(statuses)
    total = (await db.execute(select(func.count()).select_from(CollegeRequest).where(where))).scalar_one()
    rows = (
        await db.execute(
            select(CollegeRequest, User.full_name, User.email)
            .join(User, User.id == CollegeRequest.user_id)
            .where(where).order_by(CollegeRequest.created_at.desc()).limit(limit).offset(offset)
        )
    ).all()
    return AdminRequestPage(
        items=[AdminCollegeRequest(**_read(row), user_name=name, user_email=email) for row, name, email in rows],
        total=total,
    )


@admin_router.post("/{request_id}/decision", response_model=CollegeRequestRead)
async def admin_decide_college_request(
    request_id: UUID, body: DecisionInput, admin: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(CollegeRequest, request_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    row = await requests_service.decide(db, row, body.action, body.reason, admin, body.college_name)
    return CollegeRequestRead(**_read(row))
