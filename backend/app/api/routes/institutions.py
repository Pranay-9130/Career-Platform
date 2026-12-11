"""College linking: students and faculty prove a college email, then an admin approves (AspirePath 2.0, P1)."""
import json
from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, require_role
from app.core.database import get_db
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


class StudentLinkRead(BaseModel):
    id: UUID
    institution_id: UUID
    institution_name: str
    institutional_email: str
    roll_number: str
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
    college_email: str = Field(..., min_length=5, max_length=255)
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
    grading_scale: Optional[str] = Field(None, max_length=20)
    cgpa_rule: Optional[str] = Field(None, max_length=2000)


class InstitutionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(None, min_length=2, max_length=200)
    status: Optional[Literal[INSTITUTION_STATUSES]] = None
    auto_link_enabled: Optional[bool] = None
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
    return [InstitutionOption(id=i.id, name=i.name, slug=i.slug) for i in rows.scalars()]


@router.get("/me", response_model=MyLinks)
async def my_links(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    student = await links.get_student_membership(db, user)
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
            InstitutionOption(id=suggestion.id, name=suggestion.name, slug=suggestion.slug) if suggestion else None
        ),
        recovery=await _recovery_out(db, user),
    )


@router.post("/me/student", response_model=StudentLinkRead, status_code=status.HTTP_202_ACCEPTED)
async def link_college(
    body: StudentLinkInput, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)
):
    _not_admin(user)
    _limit_codes(user)
    row = await links.start_student_link(db, user, body.institution_id, body.college_email, body.roll_number, body.consent)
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
        auto_link_enabled=institution.auto_link_enabled, grading_scale=institution.grading_scale,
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
    institution = Institution(
        name=body.name.strip(), slug=slug, status=body.status, auto_link_enabled=body.auto_link_enabled,
        grading_scale=(body.grading_scale or "").strip() or None, cgpa_rule=(body.cgpa_rule or "").strip() or None,
    )
    db.add(institution)
    await db.commit()
    return await _institution_read(db, institution)


@admin_router.patch("/{institution_id}", response_model=InstitutionRead)
async def admin_edit_college(institution_id: UUID, body: InstitutionUpdate, db: AsyncSession = Depends(get_db)):
    institution = await _get_institution(db, institution_id)
    data = body.model_dump(exclude_unset=True)
    for field in ("grading_scale", "cgpa_rule"):
        if field in data:
            data[field] = (data[field] or "").strip() or None
    if "name" in data:
        if data["name"] is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Name is required.")
        data["name"] = data["name"].strip()
    for field in ("status", "auto_link_enabled"):
        if field in data and data[field] is None:
            data.pop(field)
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
