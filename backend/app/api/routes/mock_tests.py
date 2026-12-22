"""Drive-linked and standalone mock test routes (AspirePath 2.0, CR-06)."""
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.database import get_db
from app.models.user import User
from app.services import mock_tests as svc

router = APIRouter(prefix="/campus", tags=["Mock tests"])


class MockTestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    institution_id: Optional[UUID] = None
    drive_id: Optional[UUID] = None
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field("", max_length=3000)
    instructions: str = Field("", max_length=3000)
    attachment_url: Optional[str] = Field(None, max_length=500)
    mode: Literal["offline", "external", "hosted"] = "offline"
    start_at: Optional[str] = None
    end_at: Optional[str] = None
    duration_minutes: int = Field(60, ge=5, le=480)
    venue_or_link: Optional[str] = Field(None, max_length=500)
    max_score: float = Field(100, gt=0, le=10000)
    pass_score: Optional[float] = Field(None, ge=0, le=10000)
    accept_deadline: Optional[str] = None
    withdraw_deadline: Optional[str] = None
    audience: Optional[dict] = None


class ParticipantReviewInput(BaseModel):
    attendance: Optional[Literal["accepted", "attended", "absent"]] = None
    score: Optional[float] = None
    review: Optional[str] = Field(None, max_length=2000)
    feedback: Optional[str] = Field(None, max_length=2000)
    weak_areas: Optional[str] = Field(None, max_length=2000)
    improvements: Optional[str] = Field(None, max_length=2000)
    publish: bool = False
    correction_reason: Optional[str] = Field(None, max_length=500)


class BulkResultImportInput(BaseModel):
    csv_text: Optional[str] = Field(None, min_length=1, max_length=500000)
    xlsx_base64: Optional[str] = Field(None, min_length=1, max_length=1000000)
    preview_token: Optional[str] = None


@router.post("/mock-tests", status_code=201)
async def create_mock_test(
    body: MockTestCreate, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    row = await svc.create_test(db, user, body.model_dump())
    return await svc.test_read(db, row)


@router.get("/mock-tests")
async def list_mock_tests(
    drive_id: Optional[UUID] = None,
    standalone: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await svc.list_tests(db, user, drive_id, standalone)


@router.get("/mock-tests/{test_id}")
async def get_mock_test(test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await svc.test_read(db, await svc._test_in_scope(db, user, test_id))


@router.post("/mock-tests/{test_id}/publish")
async def publish_mock_test(test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)):
    return await svc.test_read(db, await svc.publish_test(db, user, test_id))


@router.get("/mock-tests/{test_id}/participants")
async def list_mock_participants(
    test_id: UUID,
    roll: str = Query("", max_length=40),
    branch: str = Query("", max_length=120),
    batch: Optional[int] = Query(None, ge=1900, le=2200),
    status_filter: str = Query("", alias="status", max_length=20),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await svc.list_participants(db, user, test_id, roll, branch, batch, status_filter)


@router.put("/mock-tests/{test_id}/participants/{student_id}/review")
async def review_mock_participant(
    test_id: UUID,
    student_id: UUID,
    body: ParticipantReviewInput,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    p = await svc.review_participant(db, user, test_id, student_id, body.model_dump(exclude_unset=True))
    return {"id": p.id, "status": p.status, "score": p.score, "result_state": p.result_state}


@router.post("/mock-tests/{test_id}/publish-all")
async def publish_all_mock_results(
    test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    return await svc.publish_all_reviewed(db, user, test_id)


@router.get("/mock-tests/{test_id}/results/template", response_class=PlainTextResponse)
async def mock_results_template(
    test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    await svc._test_in_scope(db, user, test_id)
    return PlainTextResponse(
        ",".join(svc.RESULT_COLUMNS) + "\n",
        headers={"Content-Disposition": "attachment; filename=mock-test-results.csv"},
    )


@router.post("/mock-tests/{test_id}/results/import")
async def import_mock_results(
    test_id: UUID,
    body: BulkResultImportInput,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await svc.import_results(db, user, test_id, body.csv_text, body.xlsx_base64, body.preview_token)


@router.get("/mock-tests/{test_id}/export", response_class=PlainTextResponse)
async def export_mock_results(
    test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    content = await svc.export_results(db, user, test_id)
    return PlainTextResponse(
        content, headers={"Content-Disposition": "attachment; filename=mock-test-export.csv"}
    )


@router.get("/my/mock-tests")
async def my_mock_tests(
    drive_id: Optional[UUID] = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_active_user),
):
    return await svc.my_tests(db, user, drive_id)


@router.post("/my/mock-tests/{test_id}/accept")
async def accept_mock_test(
    test_id: UUID, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_active_user)
):
    return await svc.accept_test(db, user, test_id)
