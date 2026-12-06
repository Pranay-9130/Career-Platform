"""Every ATS run is saved so students can see their score over time."""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.ats_analysis import AtsAnalysis
from app.models.user import User, UserRole
from app.services import ats_history
from app.services.account_deletion import anonymize_user

RESUME = (
    "Asha Rao\nTechnical Skills: Python, FastAPI, React, PostgreSQL\n"
    "Experience: Intern at Example Labs. Built APIs that cut latency by 30%.\n"
    "Education: B.Tech Computer Science\n"
)
JOB = "Backend Developer\nRequirements: Python, FastAPI, PostgreSQL, Docker and AWS."


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def make_user(db, email):
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name="Asha Rao",
        role=UserRole.STUDENT,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


@pytest.mark.asyncio
async def test_each_analysis_is_saved(client, db_session):
    user = await make_user(db_session, "asha@example.com")
    act_as(user)

    r1 = await client.post("/api/resumes/analyze-ats", json={
        "resume_text": RESUME, "job_description": JOB, "resume_title": "asha.pdf",
    })
    r2 = await client.post("/api/resumes/analyze-ats", json={
        "resume_text": RESUME, "analysis_mode": "health_check",
    })
    assert r1.status_code == 200 and r2.status_code == 200

    res = await client.get("/api/resumes/ats-history")
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 2
    newest, oldest = body["items"]
    assert newest["analysis_mode"] == "health_check"
    assert oldest["analysis_mode"] == "job_match"
    assert oldest["score"] == r1.json()["overall_score"]
    assert oldest["resume_title"] == "asha.pdf"
    assert oldest["target_title"] == "Backend Developer"
    assert "result" not in oldest

    detail = await client.get(f"/api/resumes/ats-history/{oldest['id']}")
    assert detail.status_code == 200
    assert detail.json()["result"]["overall_score"] == oldest["score"]
    assert detail.json()["job_excerpt"].startswith("Backend Developer")


@pytest.mark.asyncio
async def test_history_is_private_and_deletable(client, db_session):
    owner = await make_user(db_session, "owner@example.com")
    other = await make_user(db_session, "other@example.com")
    act_as(owner)
    await client.post("/api/resumes/analyze-ats", json={"resume_text": RESUME, "job_description": JOB})
    entry_id = (await client.get("/api/resumes/ats-history")).json()["items"][0]["id"]

    act_as(other)
    assert (await client.get("/api/resumes/ats-history")).json()["total"] == 0
    assert (await client.get(f"/api/resumes/ats-history/{entry_id}")).status_code == 404
    assert (await client.delete(f"/api/resumes/ats-history/{entry_id}")).status_code == 404

    act_as(owner)
    assert (await client.delete(f"/api/resumes/ats-history/{entry_id}")).status_code == 204
    assert (await client.get("/api/resumes/ats-history")).json()["total"] == 0


@pytest.mark.asyncio
async def test_history_keeps_only_the_newest_entries(db_session):
    user = await make_user(db_session, "many@example.com")
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for i in range(ats_history.MAX_ENTRIES_PER_USER + 3):
        db_session.add(AtsAnalysis(
            user_id=user.id, analysis_mode="job_match", score=i, result={},
            created_at=start + timedelta(minutes=i), updated_at=start + timedelta(minutes=i),
        ))
    await db_session.commit()

    await ats_history.trim(db_session, user.id)
    await db_session.commit()

    scores = (await db_session.execute(
        select(AtsAnalysis.score).where(AtsAnalysis.user_id == user.id)
    )).scalars().all()
    assert len(scores) == ats_history.MAX_ENTRIES_PER_USER
    assert min(scores) == 3


@pytest.mark.asyncio
async def test_job_excerpt_and_titles_are_capped():
    long_job = "A" * 300 + "\n" + "x" * 9000
    assert len(ats_history.job_excerpt(long_job)) == ats_history.MAX_JOB_EXCERPT
    assert len(ats_history.target_title(long_job)) <= 200
    assert ats_history.target_title("  \n  Data Analyst Intern \nmore") == "Data Analyst Intern"
    assert ats_history.target_title("Title: Backend Developer\nCompany: X") == "Backend Developer"
    assert ats_history.target_title("") is None


@pytest.mark.asyncio
async def test_account_purge_removes_history(client, db_session):
    user = await make_user(db_session, "gone@example.com")
    act_as(user)
    await client.post("/api/resumes/analyze-ats", json={"resume_text": RESUME, "job_description": JOB})
    user_id = user.id

    await anonymize_user(db_session, user)
    await db_session.commit()

    count = (await db_session.execute(
        select(func.count()).select_from(AtsAnalysis).where(AtsAnalysis.user_id == user_id)
    )).scalar_one()
    assert count == 0


@pytest.mark.asyncio
async def test_history_requires_login(client):
    assert (await client.get("/api/resumes/ats-history")).status_code == 401
