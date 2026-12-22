"""College linking: students and faculty prove a college email, then an admin approves (AspirePath 2.0, P1)."""
import json
import csv
import io
import hashlib
import re
from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.database import get_db
from app.services.spreadsheet_import import spreadsheet_csv
from app.core.rate_limiter import account_rate_limiter
from app.models.institution import (
    DOMAIN_KINDS,
    INSTITUTION_STATUSES,
    FacultyMembership,
    Institution,
    InstitutionDomain,
    MembershipEvent,
    MembershipRequest,
    StudentMembership,
    StudentRoster,
    RosterAudit,
)
from app.models.user import User, UserRole
from app.services import institutions as links
from app.services.admin_audit import audit_admin_writes

router = APIRouter(prefix="/institutions", tags=["Institutions"])
admin_router = APIRouter(
    prefix="/admin/institutions",
    tags=["Admin Institutions"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


# ------------------------------------------------------------------ schemas

class InstitutionOption(BaseModel):
    id: UUID
    name: str
    slug: str
    institutional_otp_enabled: bool = True
    roster_enabled: bool = False
    manual_enabled: bool = False


class StudentLinkRead(BaseModel):
    id: UUID
    institution_id: UUID
    institution_name: str
    institutional_email: str
    roll_number: str
    verification_route: str = "institutional"
    status: str
    reason: Optional[str] = None
    email_verified_at: Optional[datetime] = None
    decided_at: Optional[datetime] = None
    created_at: datetime


class FacultyLinkRead(BaseModel):
    id: UUID
    institution_id: UUID
    institution_name: str
    institutional_email: str
    designation: str
    proof_note: str = ""
    status: str
    reason: Optional[str] = None
    email_verified_at: Optional[datetime] = None
    decided_at: Optional[datetime] = None
    created_at: datetime


class ChangeRequestRead(BaseModel):
    id: UUID
    request_type: str
    old_institution_name: str = ""
    new_institution_id: UUID
    new_institution_name: str = ""
    old_email: str
    new_email: str
    old_roll_number: str
    new_roll_number: str
    status: str
    reason: Optional[str] = None
    decided_at: Optional[datetime] = None
    created_at: datetime


class RecoveryRead(BaseModel):
    email: Optional[str] = None
    pending_email: Optional[str] = None
    needed: bool = False


class MyLinks(BaseModel):
    student: Optional[StudentLinkRead] = None
    faculty: List[FacultyLinkRead] = []
    change_request: Optional[ChangeRequestRead] = None
    suggested_college: Optional[InstitutionOption] = None
    recovery: RecoveryRead = RecoveryRead()


class RecoveryEmailInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=5, max_length=255)


class ChangeDecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["approve", "reject"]
    reason: Optional[str] = Field(None, max_length=1000)


class AdminChangeRequest(ChangeRequestRead):
    user_id: UUID
    user_name: str
    user_email: str


class HistoryItem(BaseModel):
    id: UUID
    event: str
    actor_name: Optional[str] = None
    reason: Optional[str] = None
    details: dict = {}
    created_at: datetime


class StudentLinkInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: UUID
    college_email: str = Field("", max_length=255)
    verification_route: Literal["institutional", "roster", "manual"] = "institutional"
    roll_number: str = Field(..., min_length=1, max_length=40)
    consent: bool


class FacultyRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: UUID
    college_email: str = Field(..., min_length=5, max_length=255)
    designation: str = Field(..., min_length=2, max_length=120)
    proof_note: str = Field("", max_length=2000)


class CodeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=4, max_length=10)


class DomainRead(BaseModel):
    id: UUID
    domain: str
    kind: str


class InstitutionRead(BaseModel):
    id: UUID
    name: str
    slug: str
    status: str
    auto_link_enabled: bool
    institutional_otp_enabled: bool = True
    roster_enabled: bool = False
    manual_enabled: bool = False
    grading_scale: Optional[str] = None
    cgpa_rule: Optional[str] = None
    domains: List[DomainRead] = []
    approved_students: int = 0
    waiting_students: int = 0
    approved_faculty: int = 0
    waiting_faculty: int = 0
    created_at: datetime


class InstitutionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=200)
    slug: Optional[str] = Field(None, max_length=120)
    status: Literal[INSTITUTION_STATUSES] = "draft"
    auto_link_enabled: bool = False
    institutional_otp_enabled: bool = True
    roster_enabled: bool = False
    manual_enabled: bool = False
    grading_scale: Optional[str] = Field(None, max_length=20)
    cgpa_rule: Optional[str] = Field(None, max_length=2000)


class InstitutionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(None, min_length=2, max_length=200)
    status: Optional[Literal[INSTITUTION_STATUSES]] = None
    auto_link_enabled: Optional[bool] = None
    institutional_otp_enabled: Optional[bool] = None
    roster_enabled: Optional[bool] = None
    manual_enabled: Optional[bool] = None
    grading_scale: Optional[str] = Field(None, max_length=20)
    cgpa_rule: Optional[str] = Field(None, max_length=2000)


class DomainInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    domain: str = Field(..., min_length=3, max_length=255)
    kind: Literal[DOMAIN_KINDS] = "student"


class DecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["approve", "reject", "revoke"]
    reason: Optional[str] = Field(None, max_length=1000)


class AdminStudentLink(StudentLinkRead):
    user_id: UUID
    user_name: str
    user_email: str


class AdminFacultyLink(FacultyLinkRead):
    user_id: UUID
    user_name: str
    user_email: str


class AdminLinkPage(BaseModel):
    items: list
    total: int


# ------------------------------------------------------------------ helpers

async def _names(db: AsyncSession, ids) -> dict:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    rows = await db.execute(select(Institution.id, Institution.name).where(Institution.id.in_(ids)))
    return {row.id: row.name for row in rows}


def _student_read(row: StudentMembership, names: dict) -> dict:
    return dict(
        id=row.id, institution_id=row.institution_id, institution_name=names.get(row.institution_id, ""),
        institutional_email=row.institutional_email, roll_number=row.roll_number, status=row.status,
        verification_route=row.verification_route,
        reason=row.reason, email_verified_at=row.email_verified_at, decided_at=row.decided_at,
        created_at=row.created_at,
    )


def _faculty_read(row: FacultyMembership, names: dict) -> dict:
    return dict(
        id=row.id, institution_id=row.institution_id, institution_name=names.get(row.institution_id, ""),
        institutional_email=row.institutional_email, designation=row.designation, proof_note=row.proof_note or "",
        status=row.status, reason=row.reason, email_verified_at=row.email_verified_at, decided_at=row.decided_at,
        created_at=row.created_at,
    )


def _change_read(row: MembershipRequest, names: dict) -> dict:
    return dict(
        id=row.id, request_type=row.request_type, old_institution_name=names.get(row.old_institution_id, ""),
        new_institution_id=row.new_institution_id, new_institution_name=names.get(row.new_institution_id, ""),
        old_email=row.old_email, new_email=row.institutional_email, old_roll_number=row.old_roll_number,
        new_roll_number=row.new_roll_number, status=row.status, reason=row.reason, decided_at=row.decided_at,
        created_at=row.created_at,
    )


async def _change_out(db: AsyncSession, row: MembershipRequest) -> ChangeRequestRead:
    names = await _names(db, [row.old_institution_id, row.new_institution_id])
    return ChangeRequestRead(**_change_read(row, names))


async def _recovery_out(db: AsyncSession, user: User) -> RecoveryRead:
    row = await links.get_recovery_email(db, user)
    verified = row.email if row and row.verified_at else None
    return RecoveryRead(
        email=verified,
        pending_email=row.pending_email if row else None,
        needed=not verified and await links.login_is_college_email(db, user),
    )


def _limit_codes(user: User) -> None:
    account_rate_limiter.check_key(f"college-code:{user.id}")


def _not_admin(user: User) -> None:
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts cannot link to a college.")


# ------------------------------------------------------------------ people

@router.get("", response_model=List[InstitutionOption])
async def list_colleges(db: AsyncSession = Depends(get_db)):
    rows = await db.execute(
        select(Institution).where(Institution.status == "approved").order_by(Institution.name)
    )
    return [InstitutionOption(id=i.id, name=i.name, slug=i.slug, institutional_otp_enabled=i.institutional_otp_enabled, roster_enabled=i.roster_enabled, manual_enabled=i.manual_enabled) for i in rows.scalars()]


@router.get("/me", response_model=MyLinks)
async def my_links(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    student = await links.get_student_membership(db, user)
    if student and student.status == "pending_approval" and student.email_verified_at is not None:
        await links.recover_verified_student_link(db, user, student)
    faculty = await links.list_faculty_memberships(db, user)
    change = await links.latest_change_request(db, user.id)
    suggestion = None
    if user.role != UserRole.ADMIN and (not student or student.status in ("rejected", "revoked")):
        suggestion = await links.suggested_institution(db, user)
    names = await _names(
        db,
        [student.institution_id if student else None]
        + [f.institution_id for f in faculty]
        + ([change.old_institution_id, change.new_institution_id] if change else []),
    )
    return MyLinks(
        student=StudentLinkRead(**_student_read(student, names)) if student else None,
        faculty=[FacultyLinkRead(**_faculty_read(f, names)) for f in faculty],
        change_request=ChangeRequestRead(**_change_read(change, names)) if change else None,
        suggested_college=(
            InstitutionOption(id=suggestion.id, name=suggestion.name, slug=suggestion.slug, institutional_otp_enabled=suggestion.institutional_otp_enabled, roster_enabled=suggestion.roster_enabled, manual_enabled=suggestion.manual_enabled) if suggestion else None
        ),
        recovery=await _recovery_out(db, user),
    )


@router.post("/me/student", response_model=StudentLinkRead, status_code=status.HTTP_202_ACCEPTED)
async def link_college(
    body: StudentLinkInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _not_admin(user)
    _limit_codes(user)
    if body.verification_route == "institutional" and len(body.college_email.strip()) < 5:
        raise HTTPException(422, "Enter your college email.")
    row = await links.start_student_link(db, user, body.institution_id, body.college_email, body.roll_number, body.consent, body.verification_route)
    return StudentLinkRead(**_student_read(row, await _names(db, [row.institution_id])))


@router.post("/me/student/resend", response_model=StudentLinkRead, status_code=status.HTTP_202_ACCEPTED)
async def resend_college_code(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    _limit_codes(user)
    row = await links.resend_student_code(db, user)
    return StudentLinkRead(**_student_read(row, await _names(db, [row.institution_id])))


@router.post("/me/student/verify", response_model=StudentLinkRead)
async def verify_college_email(
    body: CodeInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    row = await links.verify_student_link(db, user, body.code)
    return StudentLinkRead(**_student_read(row, await _names(db, [row.institution_id])))


@router.post("/me/student/change", response_model=ChangeRequestRead, status_code=status.HTTP_202_ACCEPTED)
async def ask_for_change(
    body: StudentLinkInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _not_admin(user)
    _limit_codes(user)
    row = await links.start_change_request(
        db, user, body.institution_id, body.college_email, body.roll_number, body.consent
    )
    return await _change_out(db, row)


@router.post("/me/student/change/resend", response_model=ChangeRequestRead, status_code=status.HTTP_202_ACCEPTED)
async def resend_change_code(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    _limit_codes(user)
    return await _change_out(db, await links.resend_change_code(db, user))


@router.post("/me/student/change/verify", response_model=ChangeRequestRead)
async def verify_change_email(
    body: CodeInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    return await _change_out(db, await links.verify_change_request(db, user, body.code))


@router.delete("/me/student/change", response_model=ChangeRequestRead)
async def cancel_change(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    return await _change_out(db, await links.cancel_change_request(db, user))


@router.post("/me/recovery-email", response_model=RecoveryRead, status_code=status.HTTP_202_ACCEPTED)
async def add_recovery_email(
    body: RecoveryEmailInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _limit_codes(user)
    await links.start_recovery_email(db, user, body.email)
    return await _recovery_out(db, user)


@router.post("/me/recovery-email/resend", response_model=RecoveryRead, status_code=status.HTTP_202_ACCEPTED)
async def resend_recovery_code(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    _limit_codes(user)
    await links.resend_recovery_code(db, user)
    return await _recovery_out(db, user)


@router.post("/me/recovery-email/verify", response_model=RecoveryRead)
async def verify_recovery_email(
    body: CodeInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    await links.verify_recovery_email(db, user, body.code)
    return await _recovery_out(db, user)


@router.post("/me/faculty", response_model=FacultyLinkRead, status_code=status.HTTP_202_ACCEPTED)
async def request_faculty_access(
    body: FacultyRequestInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _not_admin(user)
    _limit_codes(user)
    row = await links.start_faculty_request(
        db, user, body.institution_id, body.college_email, body.designation, body.proof_note
    )
    return FacultyLinkRead(**_faculty_read(row, await _names(db, [row.institution_id])))


@router.post("/me/faculty/{membership_id}/resend", response_model=FacultyLinkRead, status_code=status.HTTP_202_ACCEPTED)
async def resend_faculty_code(
    membership_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _limit_codes(user)
    row = await links.resend_faculty_code(db, user, membership_id)
    return FacultyLinkRead(**_faculty_read(row, await _names(db, [row.institution_id])))


@router.post("/me/faculty/{membership_id}/verify", response_model=FacultyLinkRead)
async def verify_faculty_email(
    membership_id: UUID, body: CodeInput, user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await links.verify_faculty_request(db, user, membership_id, body.code)
    return FacultyLinkRead(**_faculty_read(row, await _names(db, [row.institution_id])))


# ------------------------------------------------------------------ admin: colleges and domains

async def _institution_read(db: AsyncSession, institution: Institution) -> InstitutionRead:
    domains = (
        await db.execute(
            select(InstitutionDomain).where(InstitutionDomain.institution_id == institution.id)
            .order_by(InstitutionDomain.domain)
        )
    ).scalars()

    async def count(model, statuses):
        return (
            await db.execute(
                select(func.count()).select_from(model).where(
                    model.institution_id == institution.id, model.status.in_(statuses)
                )
            )
        ).scalar_one()

    return InstitutionRead(
        id=institution.id, name=institution.name, slug=institution.slug, status=institution.status,
        auto_link_enabled=institution.auto_link_enabled, institutional_otp_enabled=institution.institutional_otp_enabled,
        roster_enabled=institution.roster_enabled, manual_enabled=institution.manual_enabled, grading_scale=institution.grading_scale,
        cgpa_rule=institution.cgpa_rule, created_at=institution.created_at,
        domains=[DomainRead(id=d.id, domain=d.domain, kind=d.kind) for d in domains],
        approved_students=await count(StudentMembership, ("approved",)),
        waiting_students=await count(StudentMembership, ("pending_approval",)),
        approved_faculty=await count(FacultyMembership, ("approved",)),
        waiting_faculty=await count(FacultyMembership, ("pending_approval",)),
    )


async def _get_institution(db: AsyncSession, institution_id: UUID) -> Institution:
    institution = await db.get(Institution, institution_id)
    if not institution:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
    return institution


@admin_router.get("", response_model=List[InstitutionRead])
async def admin_list_colleges(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Institution).order_by(Institution.name))).scalars().all()
    return [await _institution_read(db, i) for i in rows]


@admin_router.post("", response_model=InstitutionRead, status_code=status.HTTP_201_CREATED)
async def admin_add_college(body: InstitutionInput, db: AsyncSession = Depends(get_db)):
    slug = links.slugify(body.slug or body.name)
    if (await db.execute(select(Institution.id).where(Institution.slug == slug))).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "A college with this short name already exists.")
    if not (body.institutional_otp_enabled or body.roster_enabled or body.manual_enabled):
        raise HTTPException(422, "Enable at least one verification method.")
    institution = Institution(
        institutional_otp_enabled=body.institutional_otp_enabled, roster_enabled=body.roster_enabled, manual_enabled=body.manual_enabled,
        name=body.name.strip(), slug=slug, status=body.status, auto_link_enabled=body.auto_link_enabled,
        grading_scale=(body.grading_scale or "").strip() or None, cgpa_rule=(body.cgpa_rule or "").strip() or None,
    )
    db.add(institution)
    await db.commit()
    return await _institution_read(db, institution)


@admin_router.patch("/{institution_id}", response_model=InstitutionRead)
async def admin_edit_college(institution_id: UUID, body: InstitutionUpdate, db: AsyncSession = Depends(get_db)):
    institution = await _get_institution(db, institution_id)
    await db.execute(select(Institution.id).where(Institution.id == institution_id).with_for_update())
    await db.refresh(institution)
    data = body.model_dump(exclude_unset=True)
    for field in ("grading_scale", "cgpa_rule"):
        if field in data:
            data[field] = (data[field] or "").strip() or None
    if "name" in data:
        if data["name"] is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Name is required.")
        data["name"] = data["name"].strip()
    for field in ("status", "auto_link_enabled", "institutional_otp_enabled", "roster_enabled", "manual_enabled"):
        if field in data and data[field] is None:
            data.pop(field)
    if not any(data.get(field, getattr(institution, field)) for field in ("institutional_otp_enabled", "roster_enabled", "manual_enabled")):
        raise HTTPException(422, "Enable at least one verification method.")
    for field, value in data.items():
        setattr(institution, field, value)
    await db.commit()
    return await _institution_read(db, institution)


@admin_router.post("/{institution_id}/domains", response_model=InstitutionRead, status_code=status.HTTP_201_CREATED)
async def admin_add_domain(institution_id: UUID, body: DomainInput, db: AsyncSession = Depends(get_db)):
    institution = await _get_institution(db, institution_id)
    domain = links.clean_domain(body.domain)
    if (await db.execute(select(InstitutionDomain.id).where(InstitutionDomain.domain == domain))).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "This domain is already used by a college.")
    db.add(InstitutionDomain(institution_id=institution.id, domain=domain, kind=body.kind))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This domain is already used by a college.")
    return await _institution_read(db, institution)


@admin_router.delete("/{institution_id}/domains/{domain_id}", response_model=InstitutionRead)
async def admin_remove_domain(institution_id: UUID, domain_id: UUID, db: AsyncSession = Depends(get_db)):
    institution = await _get_institution(db, institution_id)
    domain = await db.get(InstitutionDomain, domain_id)
    if not domain or domain.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Domain not found.")
    await db.delete(domain)
    await db.commit()
    return await _institution_read(db, institution)


# ------------------------------------------------------------------ admin: link requests

async def _admin_list(db, model, read, statuses, institution_id, limit, offset):
    query = select(model, User.full_name, User.email).join(User, User.id == model.user_id)
    count_query = select(func.count()).select_from(model)
    if statuses:
        query = query.where(model.status.in_(statuses))
        count_query = count_query.where(model.status.in_(statuses))
    if institution_id:
        query = query.where(model.institution_id == institution_id)
        count_query = count_query.where(model.institution_id == institution_id)
    total = (await db.execute(count_query)).scalar_one()
    rows = (await db.execute(query.order_by(model.updated_at.desc()).limit(limit).offset(offset))).all()
    names = await _names(db, [r[0].institution_id for r in rows])
    items = [dict(read(r[0], names), user_id=r[0].user_id, user_name=r[1], user_email=r[2]) for r in rows]
    return {"items": items, "total": total}


def _statuses(value: Optional[str]) -> list:
    return [s for s in (value or "").split(",") if s]


@router.get("/faculty/student-links")
async def faculty_student_links(
    institution_id: Optional[UUID] = None,
    status_filter: str = Query("pending_approval", alias="status"),
    q: str = Query("", max_length=100),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await links.faculty_student_links(db, user, institution_id, status_filter, q, limit, offset)


class FacultyBulkMembershipItem(BaseModel):
    membership_id: UUID
    expected_state: Optional[str] = None


class FacultyBulkMembershipDecision(BaseModel):
    action: Literal["approve", "reject"]
    attestation: bool = False
    reason: Optional[str] = Field(None, max_length=500)
    items: List[FacultyBulkMembershipItem] = Field(..., min_length=1, max_length=100)


@router.post("/faculty/student-links/bulk-decision")
async def faculty_bulk_decide_student_links(
    body: FacultyBulkMembershipDecision,
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await links.faculty_bulk_decide_student_links(
        db, user, body.action, [i.model_dump() for i in body.items], body.attestation, body.reason
    )


@router.post("/faculty/student-links/{membership_id}/decision", response_model=StudentLinkRead)
async def faculty_decide_student_link(
    membership_id: UUID,
    body: DecisionInput,
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await links.faculty_decide_student_link(db, user, membership_id, body.action, body.reason)
    return StudentLinkRead(**_student_read(row, await _names(db, [row.institution_id])))


@admin_router.post("/students/recheck-pending")
async def admin_recheck_pending_students(
    institution_id: Optional[UUID] = None,
    db: AsyncSession = Depends(get_db),
):
    return await links.recheck_pending_student_links(db, institution_id)


@admin_router.get("/students", response_model=AdminLinkPage)
async def admin_student_links(
    status_filter: Optional[str] = Query(None, alias="status"), institution_id: Optional[UUID] = None,
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0), db: AsyncSession = Depends(get_db),
):
    page = await _admin_list(db, StudentMembership, _student_read, _statuses(status_filter), institution_id, limit, offset)
    page["items"] = [AdminStudentLink(**i) for i in page["items"]]
    return page


@admin_router.get("/faculty", response_model=AdminLinkPage)
async def admin_faculty_links(
    status_filter: Optional[str] = Query(None, alias="status"), institution_id: Optional[UUID] = None,
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0), db: AsyncSession = Depends(get_db),
):
    page = await _admin_list(db, FacultyMembership, _faculty_read, _statuses(status_filter), institution_id, limit, offset)
    page["items"] = [AdminFacultyLink(**i) for i in page["items"]]
    return page


@admin_router.post("/students/{membership_id}/decision", response_model=StudentLinkRead)
async def admin_decide_student(
    membership_id: UUID, body: DecisionInput, admin: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(StudentMembership, membership_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    row = await links.decide(db, row, body.action, body.reason, admin)
    return StudentLinkRead(**_student_read(row, await _names(db, [row.institution_id])))


@admin_router.post("/faculty/{membership_id}/decision", response_model=FacultyLinkRead)
async def admin_decide_faculty(
    membership_id: UUID, body: DecisionInput, admin: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(FacultyMembership, membership_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    row = await links.decide(db, row, body.action, body.reason, admin)
    return FacultyLinkRead(**_faculty_read(row, await _names(db, [row.institution_id])))


# ------------------------------------------------------------------ admin: change requests and history

@admin_router.get("/changes", response_model=AdminLinkPage)
async def admin_change_requests(
    status_filter: Optional[str] = Query(None, alias="status"), institution_id: Optional[UUID] = None,
    limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0), db: AsyncSession = Depends(get_db),
):
    query = select(MembershipRequest, User.full_name, User.email).join(User, User.id == MembershipRequest.user_id)
    count_query = select(func.count()).select_from(MembershipRequest)
    statuses = _statuses(status_filter)
    if statuses:
        query = query.where(MembershipRequest.status.in_(statuses))
        count_query = count_query.where(MembershipRequest.status.in_(statuses))
    if institution_id:
        either = (MembershipRequest.new_institution_id == institution_id) | (
            MembershipRequest.old_institution_id == institution_id
        )
        query = query.where(either)
        count_query = count_query.where(either)
    total = (await db.execute(count_query)).scalar_one()
    rows = (await db.execute(query.order_by(MembershipRequest.updated_at.desc()).limit(limit).offset(offset))).all()
    names = await _names(db, [i for r in rows for i in (r[0].old_institution_id, r[0].new_institution_id)])
    items = [
        AdminChangeRequest(**_change_read(r[0], names), user_id=r[0].user_id, user_name=r[1], user_email=r[2])
        for r in rows
    ]
    return {"items": items, "total": total}


@admin_router.post("/changes/{request_id}/decision", response_model=ChangeRequestRead)
async def admin_decide_change(
    request_id: UUID, body: ChangeDecisionInput, admin: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(MembershipRequest, request_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    row = await links.decide_change(db, row, body.action, body.reason, admin)
    return await _change_out(db, row)


async def _history(db: AsyncSession, kind: str, membership_id: UUID) -> List[HistoryItem]:
    rows = (
        await db.execute(
            select(MembershipEvent, User.full_name)
            .outerjoin(User, User.id == MembershipEvent.actor_id)
            .where(MembershipEvent.membership_kind == kind, MembershipEvent.membership_id == membership_id)
            .order_by(MembershipEvent.created_at, MembershipEvent.id)
        )
    ).all()
    return [
        HistoryItem(
            id=event.id, event=event.event, actor_name=actor, reason=event.reason,
            details=json.loads(event.details) if event.details else {}, created_at=event.created_at,
        )
        for event, actor in rows
    ]


@admin_router.get("/students/{membership_id}/history", response_model=List[HistoryItem])
async def admin_student_history(membership_id: UUID, db: AsyncSession = Depends(get_db)):
    if not await db.get(StudentMembership, membership_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Link not found.")
    return await _history(db, "student", membership_id)


@admin_router.get("/faculty/{membership_id}/history", response_model=List[HistoryItem])
async def admin_faculty_history(membership_id: UUID, db: AsyncSession = Depends(get_db)):
    if not await db.get(FacultyMembership, membership_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found.")
    return await _history(db, "faculty", membership_id)


# Roster access derives from an approved placement faculty membership.
async def _roster_college(db, user, institution_id, lock=False):
    if user.role != UserRole.ADMIN and institution_id not in await links.approved_faculty_institution_ids(db, user):
        raise HTTPException(403, "College roster access is restricted.")
    query = select(Institution).where(Institution.id == institution_id, Institution.status == "approved")
    college = (await db.execute(query.with_for_update() if lock else query)).scalar_one_or_none()
    if not college or not college.roster_enabled:
        raise HTTPException(403, "Roster verification is unavailable.")
    return college


ROSTER_COLUMNS = ("full_name", "roll_number", "email", "degree", "branch", "section", "graduation_year")
ROSTER_REQUIRED = set(ROSTER_COLUMNS[:3])


class RosterImport(BaseModel):
    csv_text: Optional[str] = Field(None, min_length=1, max_length=500000)
    preview_token: Optional[str] = None
    xlsx_base64: Optional[str] = Field(None, min_length=1, max_length=1000000)
    cohort_degree: Optional[str] = Field(None, max_length=120)
    cohort_branch: Optional[str] = Field(None, max_length=120)
    cohort_graduation_year: Optional[int] = Field(None, ge=1900, le=2200)


def _parse_roster(text):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff"), newline=""))
    if not reader.fieldnames or not ROSTER_REQUIRED.issubset(reader.fieldnames) or not set(reader.fieldnames).issubset(ROSTER_COLUMNS) or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise HTTPException(422, "Use the template column headings.")
    rows, errors, seen, emails = [], [], set(), set()
    for index, raw in enumerate(reader, 2):
        if index > 1001:
            raise HTTPException(422, "Import at most 1,000 rows.")
        if None in raw or any(v is None for v in raw.values()):
            errors.append({"row": index, "message": "Incorrect number of columns."})
            continue
        row = {key: (raw.get(key) or "").strip() for key in ROSTER_COLUMNS}
        row["roll_number"] = row["roll_number"].upper()
        row["email"] = links.normalize_email(row["email"])
        lengths = (150, 40, 255, 120, 120, 40, 4)
        if any(len(row[key]) > limit or row[key].startswith(("=", "+", "-", "@")) for key, limit in zip(ROSTER_COLUMNS, lengths)):
            errors.append({"row": index, "message": "Invalid length or spreadsheet formula."})
            continue
        if any(not row[key] for key in ROSTER_REQUIRED) or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", row["email"]):
            errors.append({"row": index, "message": "Name, roll and valid email are required."})
            continue
        if row["roll_number"] in seen:
            errors.append({"row": index, "message": "Duplicate roll number."})
            continue
        if row["email"] in emails:
            errors.append({"row": index, "message": "Duplicate authorized email."})
            continue
        emails.add(row["email"])
        seen.add(row["roll_number"])
        year = row["graduation_year"]
        if year and (not year.isdecimal() or not 1900 <= int(year) <= 2200):
            errors.append({"row": index, "message": "Invalid graduation year."})
            continue
        row["graduation_year"] = int(year) if year else None
        # Columns left out of the file are not touched on records that already exist.
        rows.append((index, {key: row[key] or None for key in ROSTER_COLUMNS if key in reader.fieldnames}))
    return rows, errors


def _roster_read(row):
    return {"id": str(row.id), **{key: getattr(row, key) for key in ROSTER_COLUMNS},
            "active": row.active, "claimed": row.claimed_user_id is not None}


@router.get("/{institution_id}/roster/template", response_class=PlainTextResponse)
async def roster_template(institution_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    await _roster_college(db, user, institution_id)
    return PlainTextResponse(",".join(ROSTER_COLUMNS) + "\n", headers={"Content-Disposition": "attachment; filename=student-roster.csv"})


def _roster_filter_query(
    institution_id: UUID,
    q: str = "",
    degree: str = "",
    branch: str = "",
    section: str = "",
    graduation_year: Optional[int] = None,
    claim_status: str = "",
):
    query = select(StudentRoster).where(StudentRoster.institution_id == institution_id)
    if q:
        query = query.where(
            StudentRoster.roll_number.contains(q.upper())
            | StudentRoster.full_name.ilike(f"%{q}%")
            | StudentRoster.email.contains(q.strip().lower())
        )
    if degree.strip():
        query = query.where(StudentRoster.degree.ilike(degree.strip()))
    if branch.strip():
        query = query.where(StudentRoster.branch.ilike(branch.strip()))
    if section.strip():
        query = query.where(StudentRoster.section.ilike(section.strip()))
    if graduation_year is not None:
        query = query.where(StudentRoster.graduation_year == graduation_year)
    if claim_status == "claimed":
        query = query.where(StudentRoster.claimed_user_id.is_not(None))
    elif claim_status == "unclaimed":
        query = query.where(StudentRoster.claimed_user_id.is_(None), StudentRoster.active.is_(True))
    elif claim_status == "inactive":
        query = query.where(StudentRoster.active.is_(False))
    return query


@router.get("/{institution_id}/roster")
async def roster_list(
    institution_id: UUID,
    response: Response,
    q: str = Query("", max_length=100),
    degree: str = Query("", max_length=120),
    branch: str = Query("", max_length=120),
    section: str = Query("", max_length=40),
    graduation_year: Optional[int] = Query(None, ge=1900, le=2200),
    claim_status: str = Query("", max_length=20),
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    await _roster_college(db, user, institution_id)
    query = _roster_filter_query(institution_id, q, degree, branch, section, graduation_year, claim_status)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    response.headers["X-Total-Count"] = str(total)
    rows = (await db.execute(query.order_by(StudentRoster.roll_number).offset(offset).limit(limit))).scalars()
    return [_roster_read(row) for row in rows]


@router.get("/{institution_id}/roster/export", response_class=PlainTextResponse)
async def roster_export(
    institution_id: UUID,
    q: str = Query("", max_length=100),
    degree: str = Query("", max_length=120),
    branch: str = Query("", max_length=120),
    section: str = Query("", max_length=40),
    graduation_year: Optional[int] = Query(None, ge=1900, le=2200),
    claim_status: str = Query("", max_length=20),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    from app.services.campus_drives import export_cell

    await _roster_college(db, user, institution_id)
    query = _roster_filter_query(institution_id, q, degree, branch, section, graduation_year, claim_status)
    rows = (await db.execute(query.order_by(StudentRoster.roll_number).limit(5000))).scalars()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([*ROSTER_COLUMNS, "active", "claimed"])
    for row in rows:
        writer.writerow([
            *(export_cell(col, getattr(row, col)) for col in ROSTER_COLUMNS),
            "yes" if row.active else "no",
            "yes" if row.claimed_user_id else "no",
        ])
    return PlainTextResponse(
        buf.getvalue(),
        headers={"Content-Disposition": "attachment; filename=student-roster-export.csv"},
    )


@router.post("/{institution_id}/roster/import")
async def roster_import(institution_id: UUID, body: RosterImport, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    _limit_codes(user)
    await _roster_college(db, user, institution_id, lock=True)
    text = spreadsheet_csv(body.csv_text, body.xlsx_base64, 1000, 7)
    rows, errors = _parse_roster(text)
    cohort = {
        "degree": (body.cohort_degree or "").strip() or None,
        "branch": (body.cohort_branch or "").strip() or None,
        "graduation_year": body.cohort_graduation_year,
    }
    for _, data in rows:
        for key, val in cohort.items():
            if val is not None and not data.get(key):
                data[key] = val
    rolls = [row["roll_number"] for _, row in rows]
    current = {row.roll_number: row for row in (await db.execute(select(StudentRoster).where(
        StudentRoster.institution_id == institution_id, StudentRoster.roll_number.in_(rolls)))).scalars()}
    existing_emails = {row.email: row.roll_number for row in (await db.execute(select(StudentRoster).where(
        StudentRoster.institution_id == institution_id, StudentRoster.email.in_([data["email"] for _, data in rows])))).scalars()}
    changes = []
    for index, data in rows:
        if data["email"] in existing_emails and existing_emails[data["email"]] != data["roll_number"]:
            errors.append({"row": index, "message": "Email is already assigned to another record. Review the roll number."})
            continue
        old = current.get(data["roll_number"])
        differs = {key for key, value in data.items() if old and (getattr(old, key) or None) != value}
        if old and old.claimed_user_id and differs - {"full_name", "section"}:
            kind = "review"  # a linked student's identity or academics: left as is, corrected one by one
        else:
            kind = "new" if not old else "changed" if differs else "unchanged"
        changes.append({"row": index, "roll_number": data["roll_number"], "kind": kind})
    fingerprint = hashlib.sha256(json.dumps([str(institution_id), str(user.id), text, cohort,
        [(r, _roster_read(current[r])) for r in sorted(current)], changes, errors], sort_keys=True).encode()).hexdigest()
    if body.preview_token is None:
        return {"preview_token": fingerprint, "changes": changes, "errors": errors}
    if body.preview_token != fingerprint or errors:
        raise HTTPException(409, "Preview again and correct all errors before importing.")
    kinds = {change["roll_number"]: change["kind"] for change in changes}
    for _, data in rows:
        old = current.get(data["roll_number"])
        if kinds[data["roll_number"]] == "review":
            continue
        if old:
            for key, value in data.items():
                setattr(old, key, value)
        else:
            db.add(StudentRoster(institution_id=institution_id, **data))
    await db.flush()
    # A previously registered account may be matched only when it supplied a roll and
    # consented to a pending personal-email link. Email alone never creates membership.
    matched = 0
    pending = (await db.execute(select(StudentMembership, User, StudentRoster)
        .join(User, User.id == StudentMembership.user_id)
        .join(StudentRoster, (StudentRoster.institution_id == StudentMembership.institution_id) &
              (StudentRoster.roll_number == StudentMembership.roll_number) &
              (StudentRoster.email == User.email))
        .where(StudentMembership.institution_id == institution_id, StudentMembership.status == "pending_approval",
            StudentMembership.verification_route == "manual", User.is_verified.is_(True), User.is_active.is_(True),
            StudentRoster.active.is_(True), StudentRoster.claimed_user_id.is_(None),
            StudentRoster.roll_number.in_(rolls)))).all()
    for membership, student, record in pending:
        if links.normalize_email(student.email) != membership.institutional_email:
            continue
        prior = (await db.execute(select(StudentRoster.id).where(StudentRoster.claimed_user_id == student.id))).first()
        if prior:
            continue
        try:
            await links._check_student_claims(db, membership)
        except HTTPException:
            continue
        membership.verification_route = "roster"
        membership.status = "approved"
        membership.decided_at = links.utcnow()
        record.claimed_user_id = student.id
        links.log_event(db, membership, "auto_approved", user, reason="Authorized roster import")
        await db.flush()
        await links.fill_profile_from_roster(db, student, record)
        matched += 1
    counts = {kind: sum(c["kind"] == kind for c in changes) for kind in ("new", "changed", "unchanged", "review")}
    counts["linked"] = matched
    counts["errors"] = len(errors)
    if any(cohort.values()):
        counts["cohort"] = {k: v for k, v in cohort.items() if v is not None}
    db.add(RosterAudit(institution_id=institution_id, actor_id=user.id, action="import", details=json.dumps(counts)))
    await db.commit()
    return {"counts": counts}


class RosterEdit(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=150)
    email: str = Field(..., min_length=5, max_length=255)
    roll_number: str = Field(..., min_length=1, max_length=40)
    active: bool
    degree: Optional[str] = Field(None, max_length=120)
    branch: Optional[str] = Field(None, max_length=120)
    section: Optional[str] = Field(None, max_length=40)
    graduation_year: Optional[int] = Field(None, ge=1900, le=2200)
    review_reason: Optional[str] = Field(None, max_length=500)


@router.patch("/{institution_id}/roster/{record_id}")
async def roster_edit(institution_id: UUID, record_id: UUID, body: RosterEdit, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    await _roster_college(db, user, institution_id, lock=True)
    row = (await db.execute(select(StudentRoster).where(StudentRoster.id == record_id, StudentRoster.institution_id == institution_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Student record not found.")
    data = body.model_dump(exclude={"review_reason"})
    data.update(email=links.normalize_email(body.email), roll_number=body.roll_number.strip().upper(), full_name=body.full_name.strip())
    if not data["roll_number"] or not data["full_name"] or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", data["email"]):
        raise HTTPException(422, "Invalid student details.")
    reviewed_fields = [key for key in ("email", "roll_number", "active", "degree", "branch", "graduation_year") if data[key] != getattr(row, key)]
    if row.claimed_user_id and reviewed_fields:
        if user.role != UserRole.ADMIN or not (body.review_reason or "").strip():
            raise HTTPException(409, "A linked identity or academic correction requires a platform admin and review reason.")
        membership = (await db.execute(select(StudentMembership).where(StudentMembership.user_id == row.claimed_user_id,
            StudentMembership.institution_id == institution_id).with_for_update())).scalar_one_or_none()
        if membership and membership.verification_route == "roster" and membership.status == "approved" and any(key in reviewed_fields for key in ("email", "roll_number", "active")):
            membership.status = "revoked"
            membership.reason = "Roster record changed; verify your college membership again."
            membership.decided_at = links.utcnow()
            membership.decided_by = user.id
            links.log_event(db, membership, "revoked", user, reason=membership.reason)
            await links._cancel_open_changes(db, row.claimed_user_id, membership.reason)
        from app.models.placement_profile import PlacementProfile
        profile = (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == row.claimed_user_id))).scalar_one_or_none()
        if profile:
            verification = dict(profile.verification or {})
            for field in ("degree", "branch", "graduation_year"):
                if field in reviewed_fields:
                    verification[field] = "self_reported"
            profile.verification = verification
        from app.services.campus_drives import rescreen_student
        await db.flush()
        await rescreen_student(db, row.claimed_user_id)
    conflict = (await db.execute(select(StudentRoster.id).where(StudentRoster.institution_id == institution_id,
        StudentRoster.id != row.id, StudentRoster.email == data["email"]))).first()
    if conflict:
        raise HTTPException(409, "Email is already assigned to another record.")
    for key, value in data.items():
        setattr(row, key, value)
    db.add(RosterAudit(institution_id=institution_id, actor_id=user.id, action="edit", details=json.dumps({"record_id": str(record_id), "reviewed_fields": reviewed_fields})))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Roll number already exists.")
    return _roster_read(row)


@router.get("/{institution_id}/roster/history")
async def roster_history(institution_id: UUID, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    await _roster_college(db, user, institution_id)
    rows = (
        await db.execute(
            select(RosterAudit, User.full_name, User.email)
            .outerjoin(User, User.id == RosterAudit.actor_id)
            .where(RosterAudit.institution_id == institution_id)
            .order_by(RosterAudit.created_at.desc())
            .limit(50)
        )
    ).all()
    return [
        {
            "action": row.action,
            "created_at": row.created_at,
            "actor_name": full_name,
            "actor_email": email,
            "details": json.loads(row.details),
        }
        for row, full_name, email in rows
    ]
