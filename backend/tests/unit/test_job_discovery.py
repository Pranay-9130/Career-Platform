import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user, get_current_user
from app.core.config import settings
from app.core.database import Base, get_db
from app.models.job import Job
from app.models.job_discovery import DiscoveryFetch
from app.models.user import User, UserRole
from app.services import job_discovery as discovery

JOOBLE = {"totalCount": 45, "jobs": [
    {"id": -1885, "title": "Backend <b>Python</b> Developer", "company": "Capgemini", "location": "Hyderabad",
     "snippet": "&nbsp;Build <b>APIs</b>.", "salary": "", "type": "", "link": "https://in.jooble.org/jdp/-1885",
     "updated": "2026-12-03T00:00:00.0000000"},
    {"id": 77, "title": "Python Intern", "company": "Acme", "location": "Remote", "snippet": "Learn.",
     "salary": "Rs 15,000 a month", "type": "Internship", "link": "https://in.jooble.org/jdp/77?ckey=x",
     "updated": "2026-12-08T00:00:00"},
    {"id": 9, "title": "No link", "link": "http://insecure.example.com/job"},
]}
Y4W = {"page": 1, "hasMore": False, "results": [
    {"id": 250265, "title": "Marketing Intern", "company": "Suryainfo", "city": "Chennai", "type": "internship",
     "skills": "Marketing, Communication Skills", "posted": "2026-12-08",
     "url": "https://www.cos.youth4work.com/suryainfo/jobs/250265-marketing-intern-in-chennai"},
    {"id": 250268, "title": "Export Executive", "company": "Neora", "city": "Work From Home", "type": "full-time",
     "experienceYears": "0 - 1", "salaryLakhsPerYear": "1.5-1.75", "posted": "2026-12-12",
     "url": "https://www.cos.youth4work.com/neora/jobs/250268-export-executive"},
]}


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
async def client(db_session, monkeypatch):
    async def override_get_db():
        yield db_session

    calls = []

    async def fake_provider(source, keywords, location, job_type, page):
        calls.append((source, keywords, location, job_type, page))
        return 200, (JOOBLE if source == "jooble" else Y4W)

    async def fake_link(url):
        return "broken" not in url

    monkeypatch.setattr(discovery, "call_provider", fake_provider)
    monkeypatch.setattr(discovery, "link_works", fake_link)
    monkeypatch.setattr(settings, "JOOBLE_API_KEY", "test-key")
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.calls = calls
        yield c
    app.dependency_overrides.clear()


async def as_user(db, role=UserRole.ADMIN, email="admin@example.com"):
    user = User(email=email, hashed_password="x", full_name="Admin", role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    app.dependency_overrides[get_current_active_user] = lambda: user
    app.dependency_overrides[get_current_user] = lambda: user
    return user


def test_parsers_never_invent_fields():
    jobs = discovery.parse_jooble(JOOBLE)
    assert [j.source_id for j in jobs] == ["-1885", "77"]  # the http:// link is dropped
    first = jobs[0]
    assert first.title == "Backend Python Developer" and first.summary == "Build APIs ."
    assert first.salary is None and first.job_type is None and first.work_mode is None
    assert jobs[1].job_type == "Internship" and jobs[1].work_mode == "Remote"
    y = discovery.parse_youth4work(Y4W)
    assert y[0].salary is None and y[0].experience is None and y[0].skills == ["Marketing", "Communication Skills"]
    assert y[1].salary == "1.5-1.75 lakhs per year" and y[1].work_mode == "Remote" and y[1].job_type == "Full-time"


@pytest.mark.asyncio
async def test_students_cannot_use_discovery(client, db_session):
    await as_user(db_session, UserRole.STUDENT, "s@example.com")
    assert (await client.get("/api/admin/job-discovery")).status_code == 403
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble"})).status_code == 403


@pytest.mark.asyncio
async def test_fetch_stores_pending_and_skips_duplicates(client, db_session):
    await as_user(db_session)
    res = await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble", "keywords": "python", "job_type": "internship"})
    assert res.status_code == 200, res.text
    assert res.json()["added"] == 2 and res.json()["has_more"] is True
    assert client.calls[0][1] == "python internship" and client.calls[0][3] is None
    again = (await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble", "keywords": "python"})).json()
    assert again["added"] == 0 and again["duplicates"] == 2
    listed = (await client.get("/api/admin/job-discovery?status=pending")).json()
    assert listed["total"] == 2 and listed["counts"]["pending"] == 2
    usage = (await client.get("/api/admin/job-discovery/usage")).json()
    assert usage["jooble"]["calls_today"] == 2 and usage["jooble"]["last_ok"] is True
    assert "test-key" not in str(usage)


@pytest.mark.asyncio
async def test_quota_and_missing_key(client, db_session, monkeypatch):
    await as_user(db_session)
    monkeypatch.setattr(settings, "JOOBLE_DAILY_LIMIT", 1)
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble"})).status_code == 200
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble"})).status_code == 429
    monkeypatch.setattr(settings, "JOOBLE_API_KEY", "")
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble"})).status_code == 503
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "youth4work"})).status_code == 200


@pytest.mark.asyncio
async def test_provider_errors_are_logged(client, db_session, monkeypatch):
    await as_user(db_session)

    async def busy(*args):
        return 429, {}

    monkeypatch.setattr(discovery, "call_provider", busy)
    assert (await client.post("/api/admin/job-discovery/fetch", json={"source": "youth4work"})).status_code == 429
    log = (await db_session.execute(select(DiscoveryFetch))).scalar_one()
    assert log.ok is False and "rate limit" in log.error


@pytest.mark.asyncio
async def test_review_edit_approve_reject_archive(client, db_session):
    await as_user(db_session)
    await client.post("/api/admin/job-discovery/fetch", json={"source": "jooble", "keywords": "python"})
    items = (await client.get("/api/admin/job-discovery")).json()["items"]
    unknown = next(i for i in items if i["source_id"] == "-1885")
    intern = next(i for i in items if i["source_id"] == "77")

    # No job type from the source: admin must pick one.
    assert (await client.post(f"/api/admin/job-discovery/{unknown['id']}/approve", json={})).status_code == 422
    res = await client.patch(f"/api/admin/job-discovery/{unknown['id']}", json={"job_type": "Full-time", "apply_url": "https://broken.example.com/x"})
    assert res.status_code == 200
    assert (await client.post(f"/api/admin/job-discovery/{unknown['id']}/approve", json={})).status_code == 409
    res = await client.post(f"/api/admin/job-discovery/{unknown['id']}/approve", json={"skip_link_check": True})
    assert res.status_code == 200 and res.json()["status"] == "approved"

    job = await db_session.get(Job, __import__("uuid").UUID(res.json()["job_id"]))
    assert job.source_name == "Jooble" and job.application_method == "EXTERNAL_URL"
    assert job.stipend_or_salary == "Not specified" and job.eligible_batches == [] and job.deadline is None

    public = (await client.get("/api/jobs?job_type=Full-time")).json()
    assert any(j["title"] == "Backend Python Developer" and j["source_name"] == "Jooble" for j in public["items"])

    assert (await client.post(f"/api/admin/job-discovery/{intern['id']}/reject", json={"reason": "Spam"})).json()["status"] == "rejected"
    assert (await client.post(f"/api/admin/job-discovery/{intern['id']}/approve", json={})).status_code == 409

    res = await client.post(f"/api/admin/job-discovery/{unknown['id']}/archive", json={})
    assert res.json()["status"] == "archived"
    await db_session.refresh(job)
    assert job.is_active is False
