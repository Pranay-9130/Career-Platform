"""Campus drives: placement staff routes and the student view (AspirePath 2.0, P3)."""
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.database import get_db
from app.core.rate_limiter import client_ip
from app.models.user import User
from app.services import campus_drives as drives

router = APIRouter(prefix="/campus", tags=["Campus drives"])

ListName = Literal["all", "eligible", "ineligible", "needs_review", "interested", "shortlisted"]


class DriveInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: Optional[UUID] = None
    title: str = Field(..., max_length=200)
    company_name: str = Field(..., max_length=200)
    job_type: str = "Full-time"
    location: Optional[str] = Field(None, max_length=150)
    compensation: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, max_length=5000)
    deadline: Optional[str] = None
    criteria: Optional[dict] = None
    company_logo_url: Optional[str] = Field(None, max_length=500)
    company_website: Optional[str] = Field(None, max_length=500)
    recruiter_contact: Optional[str] = Field(None, max_length=300)
    employment_type: Optional[str] = Field(None, max_length=40)
    drive_type: Optional[str] = Field(None, max_length=40)
    work_mode: Optional[str] = Field(None, max_length=40)
    vacancies: Optional[int] = Field(None, ge=1, le=10000)
    service_agreement: Optional[str] = Field(None, max_length=300)
    responsibilities: Optional[str] = Field(None, max_length=5000)
    mandatory_skills: Optional[List[str]] = None
    preferred_skills: Optional[List[str]] = None
    notice_pdf_url: Optional[str] = Field(None, max_length=500)
    registration_open_at: Optional[str] = None
    withdrawal_deadline: Optional[str] = None
    registration_cap: Optional[int] = Field(None, ge=1, le=50000)
    rounds: Optional[List[dict]] = None
    registration_method: Optional[Literal["aspirepath", "external", "both"]] = "aspirepath"
    external_registration_url: Optional[str] = Field(None, max_length=500)
    custom_questions: Optional[List[dict]] = None
    required_documents: Optional[List[str]] = None
    consent_text: Optional[str] = Field(None, max_length=1000)


class DrivePatchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: Optional[UUID] = None
    title: Optional[str] = Field(None, max_length=200)
    company_name: Optional[str] = Field(None, max_length=200)
    job_type: Optional[str] = None
    location: Optional[str] = Field(None, max_length=150)
    compensation: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, max_length=5000)
    deadline: Optional[str] = None
    criteria: Optional[dict] = None
    company_logo_url: Optional[str] = Field(None, max_length=500)
    company_website: Optional[str] = Field(None, max_length=500)
    recruiter_contact: Optional[str] = Field(None, max_length=300)
    employment_type: Optional[str] = Field(None, max_length=40)
    drive_type: Optional[str] = Field(None, max_length=40)
    work_mode: Optional[str] = Field(None, max_length=40)
    vacancies: Optional[int] = Field(None, ge=1, le=10000)
    service_agreement: Optional[str] = Field(None, max_length=300)
    responsibilities: Optional[str] = Field(None, max_length=5000)
    mandatory_skills: Optional[List[str]] = None
    preferred_skills: Optional[List[str]] = None
    notice_pdf_url: Optional[str] = Field(None, max_length=500)
    registration_open_at: Optional[str] = None
    withdrawal_deadline: Optional[str] = None
    registration_cap: Optional[int] = Field(None, ge=1, le=50000)
    rounds: Optional[List[dict]] = None
    registration_method: Optional[Literal["aspirepath", "external", "both"]] = None
    external_registration_url: Optional[str] = Field(None, max_length=500)
    custom_questions: Optional[List[dict]] = None
    required_documents: Optional[List[str]] = None
    consent_text: Optional[str] = Field(None, max_length=1000)


class PreviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: Optional[UUID] = None
    criteria: dict = Field(default_factory=dict)


class ShortlistInput(BaseModel):
    user_ids: list[UUID] = Field(..., min_length=1, max_length=2000)


class OutcomeInput(BaseModel):
    user_id: UUID
    outcome: Optional[Literal["selected", "not_selected", "offer_declined", "absent"]] = None


# ------------------------------------------------------------------ placement staff

@router.get("/overview")
async def overview(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await drives.overview(db, user)


@router.get("/students")
async def directory(
    institution_id: Optional[UUID] = None,
    search: Optional[str] = Query(None, max_length=100),
    branch: Optional[str] = Query(None, max_length=120),
    batch: Optional[int] = Query(None, ge=2000, le=2040),
    verification: Optional[Literal["verified", "self_reported", "none", "pending_changes"]] = None,
    completion: Optional[Literal["finished", "in_progress", "not_started", "essential_pending", "essential_completed", "full_completed"]] = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.directory(
        db, user, institution_id, search, branch, batch, verification, completion, limit, offset
    )


@router.get("/drives")
async def list_drives(
    status: Optional[Literal["draft", "published", "closed", "cancelled"]] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.list_drives(db, user, status)


@router.post("/drives", status_code=201)
async def create_drive(
    payload: DriveInput, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    drive = await drives.create_drive(db, user, payload.model_dump())
    return await drives.drive_read(db, drive)


@router.post("/drives/preview")
async def preview(
    payload: PreviewInput, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    return await drives.preview(db, user, payload.institution_id, payload.criteria)


@router.get("/drives/{drive_id}")
async def get_drive(drive_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await drives.get_drive(db, user, drive_id)


@router.put("/drives/{drive_id}")
async def update_drive(
    drive_id: UUID, payload: DrivePatchInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    data = payload.model_dump(exclude_unset=True)
    data.pop("institution_id", None)
    drive = await drives.update_drive(db, user, drive_id, data)
    return await drives.drive_read(db, drive)


@router.get("/drives/{drive_id}/students")
async def drive_students(
    drive_id: UUID, list: ListName = "all", search: Optional[str] = Query(None, max_length=100),
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user),
):
    return await drives.drive_students(db, user, drive_id, list, search)


@router.post("/drives/{drive_id}/shortlist")
async def shortlist(
    drive_id: UUID, payload: ShortlistInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.shortlist(db, user, drive_id, payload.user_ids)


@router.put("/drives/{drive_id}/outcome")
async def set_outcome(
    drive_id: UUID, payload: OutcomeInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.set_outcome(db, user, drive_id, payload.user_id, payload.outcome)


@router.get("/drives/{drive_id}/export")
async def export(
    drive_id: UUID, request: Request, list: ListName = "all",
    user_id: Optional[list[UUID]] = Query(None, max_length=2000),
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user),
):
    body, filename = await drives.export_csv(db, user, drive_id, list, client_ip(request), user_id)
    return Response(
        content=body.encode("utf-8"), media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"},
    )


class CompareInput(BaseModel):
    roll_numbers: list[str] = Field(..., min_length=1, max_length=5000)


@router.get("/pilot-metrics")
async def pilot_metrics(
    institution_id: Optional[UUID] = None, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.pilot_metrics(db, user, institution_id)


@router.post("/drives/{drive_id}/compare")
async def compare(
    drive_id: UUID, payload: CompareInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.compare_with_list(db, user, drive_id, payload.roll_numbers)


@router.post("/drives/{drive_id}/copy", status_code=201)
async def copy_drive(drive_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    drive = await drives.copy_drive(db, user, drive_id)
    return await drives.drive_read(db, drive)


@router.get("/college")
async def college_details(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await drives.college_details(db, user)


class ActionReasonInput(BaseModel):
    reason: Optional[str] = Field(None, max_length=500)


class OverrideInput(BaseModel):
    user_id: UUID
    result: Literal["eligible", "ineligible", "needs_review"]
    reason: str = Field(..., max_length=500)


class RoundResultInput(BaseModel):
    user_id: UUID
    round_name: str = Field(..., min_length=1, max_length=120)
    attendance: Literal["present", "absent"]
    status: Literal["pass", "fail", "absent", "pending"]
    notes: Optional[str] = Field(None, max_length=500)


class RoundImportInput(BaseModel):
    csv_text: str = Field(..., min_length=1, max_length=500000)
    preview_token: Optional[str] = None


@router.post("/drives/{drive_id}/override")
async def override_eligibility(
    drive_id: UUID, body: OverrideInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.override_eligibility(db, user, drive_id, body.user_id, body.result, body.reason)


@router.put("/drives/{drive_id}/round-result")
async def set_round_result(
    drive_id: UUID, body: RoundResultInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.set_round_result(
        db, user, drive_id, body.user_id, body.round_name, body.attendance, body.status, body.notes
    )


@router.post("/drives/{drive_id}/round-results/import")
async def import_round_results(
    drive_id: UUID, body: RoundImportInput, db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await drives.import_round_results(db, user, drive_id, body.csv_text, body.preview_token)


# Last among the drive routes so /shortlist is not read as an action.
@router.post("/drives/{drive_id}/{action}")
async def change_status(
    drive_id: UUID, action: Literal["publish", "close", "cancel", "screen"],
    body: Optional[ActionReasonInput] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    if action == "screen":
        await drives.rescreen(db, user, drive_id)
        return await drives.get_drive(db, user, drive_id)
    drive = await drives.change_status(db, user, drive_id, action, body.reason if body else None)
    return await drives.drive_read(db, drive)


# ------------------------------------------------------------------ students

@router.get("/my/summary")
async def my_summary(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await drives.my_summary(db, user)


@router.get("/my/drives")
async def my_drives(dashboard: bool = False, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await drives.my_drives(db, user, dashboard=dashboard)


@router.post("/my/drives/{drive_id}/interest")
async def express_interest(
    drive_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    return await drives.express_interest(db, user, drive_id)


@router.delete("/my/drives/{drive_id}/interest")
async def withdraw_interest(
    drive_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    return await drives.withdraw_interest(db, user, drive_id)
