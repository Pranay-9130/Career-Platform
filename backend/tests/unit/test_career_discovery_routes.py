import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.main import app
from app.models.profile import Profile
from app.models.user import User, UserRole

STUDENT_ID = uuid.UUID("bbbbbbbb-0000-0000-0000-000000000001")


def make_student():
    return User(
        id=STUDENT_ID,
        email="discovery@example.com",
        hashed_password="hash",
        full_name="Discovery Student",
        role=UserRole.STUDENT,
        is_active=True,
        is_verified=True,
    )


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        user = make_student()
        session.add(user)
        await session.commit()
        session.info["student"] = user
        yield session
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    user = db_session.info["student"]
    app.dependency_overrides[get_current_active_user] = lambda: user
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def complete_discovery(client):
    await client.post(
        "/api/career-discovery/save-progress",
        json={"current_step": 5, "technical_interests": ["Web Development"], "skill_level": "beginner"},
    )
    session = (await client.post("/api/career-discovery/generate-assessment")).json()
    questions = session["questions"]
    answers = {q["id"]: "A" for q in questions}
    resp = await client.post("/api/career-discovery/submit-assessment", json={"answers": answers, "session_id": session["session_id"]})
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_status_prefills_education_from_profile(client, db_session):
    db_session.add(Profile(user_id=STUDENT_ID, username="discovery", university="Anna University", degree="B.E."))
    await db_session.commit()

    data = (await client.get("/api/career-discovery")).json()
    assert data["education_info"]["college_name"] == "Anna University"
    assert data["education_info"]["degree"] == "B.E."


@pytest.mark.asyncio
async def test_progress_and_answers_survive_a_reload(client):
    await client.post(
        "/api/career-discovery/save-progress",
        json={"current_step": 3, "technical_interests": ["Data Science"]},
    )
    session = (await client.post("/api/career-discovery/generate-assessment")).json()
    key = session["questions"][0]["id"]
    saved = await client.post("/api/career-discovery/save-answer", json={"question_id": key, "answer_option": " b ", "session_id": session["session_id"]})
    assert saved.json()["answers"] == {key: "B"}

    data = (await client.get("/api/career-discovery")).json()
    assert data["current_step"] == 6
    assert data["technical_interests"] == ["Data Science"]
    assert data["assessment_answers"] == {key: "B"}


@pytest.mark.asyncio
async def test_assessment_has_fifteen_questions(client):
    body = (await client.post("/api/career-discovery/generate-assessment")).json()
    assert body["status"] == "assessment_ready"
    assert body["total_questions"] == 15 == len(body["questions"])


@pytest.mark.asyncio
async def test_submit_completes_with_a_roadmap_and_summary(client):
    data = await complete_discovery(client)
    assert data["status"] == "completed"
    assert data["assessment_total"] == 15
    assert data["roadmap_progress"], "a roadmap should be produced"

    summary = (await client.get("/api/career-discovery/summary")).json()
    assert summary["show_card"] is True
    assert summary["is_completed"] is True


@pytest.mark.asyncio
async def test_roadmap_stage_status_persists(client):
    data = await complete_discovery(client)
    stage_id = data["roadmap_progress"][0]["stage_id"]

    resp = await client.post(
        "/api/career-discovery/update-roadmap", json={"stage_id": stage_id, "status": "completed"}
    )
    assert resp.status_code == 200
    roadmap = (await client.get("/api/career-discovery")).json()["roadmap_progress"]
    assert roadmap[0]["status"] == "completed"


@pytest.mark.asyncio
async def test_reset_clears_assessment_and_roadmap(client):
    await complete_discovery(client)
    data = (await client.post("/api/career-discovery/reset")).json()
    assert data["status"] == "not_started"
    assert data["current_step"] == 1
    assert not data["roadmap_progress"]
    assert not data["assessment_answers"]

    summary = (await client.get("/api/career-discovery/summary")).json()
    assert summary["is_completed"] is False


@pytest.mark.asyncio
async def test_roadmap_rejects_unknown_status(client):
    data = await complete_discovery(client)
    stage_id = data["roadmap_progress"][0]["stage_id"]
    resp = await client.post(
        "/api/career-discovery/update-roadmap", json={"stage_id": stage_id, "status": "skipped"}
    )
    assert resp.status_code == 422
    roadmap = (await client.get("/api/career-discovery")).json()["roadmap_progress"]
    assert roadmap[0]["status"] != "skipped"


@pytest.mark.asyncio
async def test_session_validation_role_selection_and_retake(client):
    first = (await client.post("/api/career-discovery/generate-assessment")).json()
    assert len(first["questions"]) == len({q["id"] for q in first["questions"]})
    assert all("correct_option" not in q for q in first["questions"])
    assert (await client.post("/api/career-discovery/generate-assessment")).json()["session_id"] == first["session_id"]
    answer = {"question_id": first["questions"][0]["id"], "answer_option": "B", "session_id": "stale"}
    assert (await client.post("/api/career-discovery/save-answer", json=answer)).status_code == 409
    answer["session_id"] = first["session_id"]
    answer["question_id"] = "unknown"
    assert (await client.post("/api/career-discovery/save-answer", json=answer)).status_code == 422
    result = await client.post("/api/career-discovery/submit-assessment", json={"session_id": first["session_id"], "answers": {q["id"]: "U" for q in first["questions"]}})
    assert result.status_code == 200, result.text
    assert result.json()["recommendations"]["primary_role"] is None
    selected = await client.post("/api/career-discovery/select-role", json={"role_name": "Python Developer"})
    assert selected.status_code == 200, selected.text
    assert selected.json()["recommendations"]["selected_role"] == "Python Developer"
    plan = await client.get("/api/placement-preparation/practice/plan")
    assert plan.json()["role"] == "Python Developer"
    await client.post("/api/career-discovery/reset")
    second = (await client.post("/api/career-discovery/generate-assessment")).json()
    assert second["session_id"] != first["session_id"]
    assert (await client.get("/api/career-discovery/history")).json()[0]["kind"] == "assessment"


@pytest.mark.asyncio
async def test_preparation_practice_and_mock_attempt(client):
    base = "/api/placement-preparation/practice"
    assert (await client.get(base + "/plan")).json()["role"] is None
    assert (await client.put(base + "/role", json={"role": "Python Developer"})).status_code == 200
    attempt = (await client.post(base + "/attempts", json={"mode": "practice"})).json()
    assert attempt["questions"] and all("correct_option" not in q for q in attempt["questions"])
    first = attempt["questions"][0]
    response = await client.post(f"{base}/attempts/{attempt['id']}/answer", json={"item_id": first["id"], "answer": "A"})
    assert response.status_code == 200, response.text
    assert "correct_option" in response.json()["feedback"]
    response = await client.post(f"{base}/attempts/{attempt['id']}/submit")
    assert response.status_code == 200, response.text
    assert response.json()["result"]["total"] == len(attempt["questions"])
    assert (await client.post(f"{base}/attempts/{attempt['id']}/submit")).json()["result"] == response.json()["result"]
    mock = (await client.post(base + "/attempts", json={"mode": "mock", "minutes": 1})).json()
    assert mock["expires_at"]
    answer = (await client.post(f"{base}/attempts/{mock['id']}/answer", json={"item_id": mock["questions"][0]["id"], "answer": "B"})).json()
    assert "feedback" not in answer and answer["result"] is None
    daily = (await client.post(base + "/attempts", json={"mode": "daily"})).json()
    assert (await client.post(base + "/attempts", json={"mode": "daily"})).json()["id"] == daily["id"]
    assert (await client.put(base + "/role", json={"role": "Data Analyst"})).status_code == 200
    plan = (await client.get(base + "/plan")).json()
    assert "Data Analysis" in plan["domains"] and len(plan["history"]) == 3


@pytest.mark.asyncio
async def test_question_bank_revision_keeps_old_attempt_and_archives(client, db_session):
    from app.api.routes.preparation_practice import BANK_COLUMNS
    import csv
    import io
    from sqlalchemy import select
    from app.models.preparation_practice import PreparationAttempt
    student = db_session.info["student"]
    base = "/api/placement-preparation/practice"
    admin = "/api/admin/placement-preparation/question-bank"
    await client.put(base + "/role", json={"role": "Python Developer"})
    attempt = (await client.post(base + "/attempts", json={"mode": "practice"})).json()
    item = attempt["questions"][0]
    assert (await client.get(admin)).status_code == 403
    student.role = UserRole.ADMIN
    await db_session.commit()
    row = [item["id"], item["domain"], item["concept"], item["difficulty"], "Revised question?", "A-value", "B-value", "C-value", "D-value", "D", "Reviewed solution.", "Synthetic test"]
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(BANK_COLUMNS)
    writer.writerow(row)
    content = stream.getvalue()
    preview = await client.post(admin + "/import", json={"csv_text": content})
    assert preview.status_code == 200, preview.text
    assert preview.json()["changes"][0]["action"] == "update"
    published = await client.post(admin + "/import", json={"csv_text": content, "preview_token": preview.json()["preview_token"]})
    assert published.status_code == 200, published.text
    assert (await client.post(admin + f"/{item['id']}/archive")).status_code == 200
    assert (await client.post(admin + f"/{item['id']}/restore/1")).status_code == 200
    student.role = UserRole.STUDENT
    await db_session.commit()
    original = (await db_session.execute(select(PreparationAttempt))).scalar_one()
    old_question = next(question for question in original.items if question["id"] == item["id"])
    assert old_question["version"] == 1 and old_question["question"] == item["question"]


@pytest.mark.asyncio
async def test_expired_attempt_is_final_and_other_student_cannot_read(client, db_session):
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models.preparation_practice import PreparationAttempt
    base = "/api/placement-preparation/practice"
    await client.put(base + "/role", json={"role": "Python Developer"})
    attempt = (await client.post(base + "/attempts", json={"mode": "mock", "minutes": 1})).json()
    row = (await db_session.execute(select(PreparationAttempt))).scalar_one()
    row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    await db_session.commit()
    response = await client.post(f"{base}/attempts/{attempt['id']}/answer", json={"item_id": attempt["questions"][0]["id"], "answer": "B"})
    assert response.status_code == 200, response.text
    assert response.json()["finished_at"] and response.json()["result"]["correct"] == 0
    other = make_student()
    other.id = uuid.uuid4()
    other.email = "other@example.com"
    db_session.add(other)
    await db_session.commit()
    app.dependency_overrides[get_current_active_user] = lambda: other
    assert (await client.get(f"{base}/attempts/{attempt['id']}")).status_code == 404


@pytest.mark.asyncio
async def test_interview_static_fallback_is_private_and_idempotent(client):
    base = "/api/placement-preparation/practice"
    await client.put(base + "/role", json={"role": "Python Developer"})
    interview = await client.post(base + "/interviews", json={"interview_type": "hr"})
    assert interview.status_code == 200, interview.text
    data = interview.json()
    response = await client.post(f"{base}/interviews/{data['id']}/response", json={"index": 0, "response": "I built a project and tested it."})
    assert response.status_code == 200
    finish = await client.post(f"{base}/interviews/{data['id']}/finish", json={"ai_consent": False})
    assert finish.status_code == 200, finish.text
    assert finish.json()["feedback"]["status"] == "self_review"
    again = await client.post(f"{base}/interviews/{data['id']}/finish", json={"ai_consent": True})
    assert again.json()["feedback"] == finish.json()["feedback"]
