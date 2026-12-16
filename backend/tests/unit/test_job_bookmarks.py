import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.main import app
from app.models.job import Job
from app.models.job_bookmark import JobBookmark
from app.models.user import User, UserRole


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        user = User(
            id=uuid.uuid4(),
            email="saver@example.com",
            hashed_password="hash",
            full_name="Saver",
            role=UserRole.STUDENT,
            is_active=True,
            is_verified=True,
        )
        session.add(user)
        await session.commit()
        session.info["student"] = user
        yield session
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session):
    async def override_get_db():
        yield db_session

    user = db_session.info["student"]
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_active_user] = lambda: user
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def add_job(db, **overrides):
    job = Job(
        title=overrides.pop("title", "Backend Intern"),
        company_name="Acme",
        domain="Software Engineering",
        job_type="Internship",
        work_mode="Remote",
        skills_required=["Python"],
        description="Build APIs",
        apply_url="https://example.com/apply",
        is_active=overrides.pop("is_active", True),
    )
    db.add(job)
    await db.commit()
    return job


@pytest.mark.asyncio
async def test_toggle_saves_then_removes(client, db_session):
    job = await add_job(db_session)

    first = (await client.post(f"/api/jobs/{job.id}/bookmark")).json()
    assert first["bookmarked"] is True
    saved = (await client.get("/api/jobs/bookmarks/my")).json()
    assert [j["id"] for j in saved] == [str(job.id)]
    assert saved[0]["is_bookmarked"] is True
    assert (await client.get(f"/api/jobs/{job.id}")).json()["is_bookmarked"] is True

    second = (await client.post(f"/api/jobs/{job.id}/bookmark")).json()
    assert second["bookmarked"] is False
    assert (await client.get("/api/jobs/bookmarks/my")).json() == []


@pytest.mark.asyncio
async def test_closed_jobs_drop_out_of_saved_list(client, db_session):
    job = await add_job(db_session)
    await client.post(f"/api/jobs/{job.id}/bookmark")

    job.is_active = False
    await db_session.commit()
    assert (await client.get("/api/jobs/bookmarks/my")).json() == []
    assert (await client.get(f"/api/jobs/{job.id}")).status_code == 404


@pytest.mark.asyncio
async def test_unknown_or_malformed_job_ids_return_404(client):
    assert (await client.post(f"/api/jobs/{uuid.uuid4()}/bookmark")).status_code == 404
    assert (await client.post("/api/jobs/not-a-uuid/bookmark")).status_code == 404
    assert (await client.get("/api/jobs/not-a-uuid")).status_code == 404


@pytest.mark.asyncio
async def test_closed_jobs_cannot_be_newly_saved(client, db_session):
    job = await add_job(db_session, is_active=False)
    assert (await client.post(f"/api/jobs/{job.id}/bookmark")).status_code == 404


@pytest.mark.asyncio
async def test_saved_closed_job_can_still_be_removed(client, db_session):
    job = await add_job(db_session)
    await client.post(f"/api/jobs/{job.id}/bookmark")
    job.is_active = False
    await db_session.commit()

    resp = await client.post(f"/api/jobs/{job.id}/bookmark")
    assert resp.status_code == 200
    assert resp.json()["bookmarked"] is False


@pytest.mark.asyncio
async def test_a_second_save_click_that_loses_the_race_reports_saved_not_500(client, db_session, monkeypatch):
    from sqlalchemy.exc import IntegrityError

    job = await add_job(db_session)
    real_commit = db_session.commit
    calls = {"n": 0}

    async def racing_commit():
        calls["n"] += 1
        if calls["n"] == 1:
            raise IntegrityError("INSERT", {}, Exception("uq_user_job_bookmark"))
        return await real_commit()

    monkeypatch.setattr(db_session, "commit", racing_commit)
    res = await client.post(f"/api/jobs/{job.id}/bookmark")
    assert res.status_code == 200
    assert res.json()["bookmarked"] is True
