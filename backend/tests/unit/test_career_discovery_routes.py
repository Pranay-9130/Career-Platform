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
    questions = (await client.post("/api/career-discovery/generate-assessment")).json()["questions"]
    answers = {q["id"]: "A" for q in questions}
    resp = await client.post("/api/career-discovery/submit-assessment", json={"answers": answers})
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
    saved = await client.post("/api/career-discovery/save-answer", json={"question_id": "q1", "answer_option": " b "})
    assert saved.json()["answers"] == {"q1": "B"}

    data = (await client.get("/api/career-discovery")).json()
    assert data["current_step"] == 3
    assert data["technical_interests"] == ["Data Science"]
    assert data["assessment_answers"] == {"q1": "B"}


@pytest.mark.asyncio
async def test_assessment_has_five_questions(client):
    body = (await client.post("/api/career-discovery/generate-assessment")).json()
    assert body["status"] == "assessment_ready"
    assert body["total_questions"] == 5 == len(body["questions"])


@pytest.mark.asyncio
async def test_submit_completes_with_a_roadmap_and_summary(client):
    data = await complete_discovery(client)
    assert data["status"] == "completed"
    assert data["assessment_total"] == 5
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
