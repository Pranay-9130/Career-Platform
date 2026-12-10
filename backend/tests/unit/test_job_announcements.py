"""Admins tell students about a new job once, in-app and by email, optionally only the eligible batches."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.api.routes import admin_job_applicants
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog, AdminEmailCampaign, EmailOptOut
from app.models.job import Job
from app.models.job_announcement import JobAnnouncement
from app.models.notification import Notification
from app.models.profile import Profile
from app.models.user import User, UserRole
from app.services import bulk_email, job_announcements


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

    scheduled = []
    monkeypatch.setattr(admin_job_applicants, "schedule_campaign", lambda campaign_id: scheduled.append(campaign_id))
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.scheduled = scheduled
        yield c
    app.dependency_overrides.clear()


async def make_user(db, email, role=UserRole.STUDENT, year=None, active=True):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name=email.split("@")[0].title(),
                role=role, is_active=active, is_verified=True)
    db.add(user)
    await db.flush()
    if role == UserRole.STUDENT:
        db.add(Profile(user_id=user.id, username=email.split("@")[0], graduation_year=year))
    await db.commit()
    return user


async def make_job(db, batches=None, active=True, deadline=None):
    job = Job(title="Data Intern", company_name="Example Labs", description="Work on dashboards.",
              eligible_batches=batches or [], is_active=active, deadline=deadline)
    db.add(job)
    await db.commit()
    return job


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def setup_students(db):
    admin = await make_user(db, "admin@example.com", role=UserRole.ADMIN)
    y26 = await make_user(db, "asha@example.com", year=2026)
    y25 = await make_user(db, "ben@example.com", year=2025)
    y24 = await make_user(db, "cara@example.com", year=2024)
    quiet = await make_user(db, "dev@example.com", year=2026)  # turned off admin emails
    await make_user(db, "gone@example.com", year=2026, active=False)
    db.add(EmailOptOut(user_id=quiet.id))
    await db.commit()
    return admin, y26, y25, y24, quiet


def test_job_batches_reads_years_and_all_batches():
    job = Job(title="t", company_name="c", description="d")
    job.eligible_batches = ["2026", " 2025 ", "2026", "Freshers"]
    assert job_announcements.job_batches(job) == [2025, 2026]
    job.eligible_batches = ["2026", "All Batches"]
    assert job_announcements.job_batches(job) == []
    job.eligible_batches = None
    assert job_announcements.job_batches(job) == []


async def test_preview_counts_follow_the_batch_choice(client, db_session):
    admin, *_ = await setup_students(db_session)
    job = await make_job(db_session, batches=["2025", "2026"])
    act_as(admin)

    eligible = (await client.get(f"/api/admin/jobs/{job.id}/announcement", params={"eligible_only": "true"})).json()
    assert eligible["announcement"] is None and eligible["can_announce"] is True and eligible["reason"] is None
    assert eligible["batches"] == [2025, 2026]
    # 2026: asha and dev; 2025: ben. Dev turned emails off, the disabled account gets nothing.
    assert eligible["recipients"] == {"in_app": 3, "email": 2}

    everyone = (await client.get(f"/api/admin/jobs/{job.id}/announcement", params={"eligible_only": "false"})).json()
    assert everyone["recipients"] == {"in_app": 4, "email": 3}


async def test_announcing_notifies_matching_students_once(client, db_session):
    admin, y26, y25, y24, quiet = await setup_students(db_session)
    job = await make_job(db_session, batches=["2025", "2026"], deadline=datetime.now(timezone.utc) + timedelta(days=9))
    act_as(admin)

    res = await client.post(f"/api/admin/jobs/{job.id}/announcement",
                            json={"in_app": True, "email": True, "eligible_only": True})
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["in_app_count"] == 3 and body["batches"] == [2025, 2026]
    assert body["email"]["total"] == 2 and body["email"]["status"] == "queued"
    assert body["sent_by"] == "Admin"

    notes = (await db_session.execute(select(Notification))).scalars().all()
    assert {n.user_id for n in notes} == {y26.id, y25.id, quiet.id}
    note = notes[0]
    assert note.title == "New job: Data Intern at Example Labs"
    assert "Example Labs is hiring for Data Intern." in note.message and "Apply by" in note.message
    assert note.link_url == f"/jobs/{job.id}" and note.type == "APPLICATION"

    campaign = (await db_session.execute(select(AdminEmailCampaign))).scalar_one()
    assert campaign.audience == {"graduation_years": [2025, 2026]}
    assert campaign.subject == "New job on AspirePath: Data Intern at Example Labs"
    assert f"/jobs/{job.id}" in campaign.body
    assert client.scheduled == [campaign.id]
    recipients = (await db_session.execute(bulk_email.recipients_query(campaign.audience))).all()
    assert {r.email for r in recipients} == {"asha@example.com", "ben@example.com"}

    state = (await client.get(f"/api/admin/jobs/{job.id}/announcement")).json()
    assert state["can_announce"] is False and state["announcement"]["in_app_count"] == 3
    assert "already" in state["reason"]

    again = await client.post(f"/api/admin/jobs/{job.id}/announcement", json={"in_app": True, "email": False})
    assert again.status_code == 409
    assert len((await db_session.execute(select(Notification))).scalars().all()) == 3

    log = (await db_session.execute(select(AdminAuditLog))).scalars().all()
    assert [entry.action for entry in log] == ["POST /api/admin/jobs/{job_id}/announcement"]


async def test_in_app_only_skips_email(client, db_session):
    admin, *_ = await setup_students(db_session)
    job = await make_job(db_session)
    act_as(admin)
    res = await client.post(f"/api/admin/jobs/{job.id}/announcement", json={"in_app": True, "email": False})
    assert res.status_code == 201
    assert res.json()["in_app_count"] == 4 and res.json()["email"] is None
    assert (await db_session.execute(select(AdminEmailCampaign))).scalars().all() == []
    assert client.scheduled == []


async def test_closed_jobs_and_empty_choices_are_refused(client, db_session):
    admin, *_ = await setup_students(db_session)
    hidden = await make_job(db_session, active=False)
    expired = await make_job(db_session, deadline=datetime.now(timezone.utc) - timedelta(days=1))
    nobody = await make_job(db_session, batches=["2030"])
    act_as(admin)

    res = await client.post(f"/api/admin/jobs/{hidden.id}/announcement", json={"in_app": True})
    assert res.status_code == 400 and "Publish" in res.json()["detail"]
    res = await client.post(f"/api/admin/jobs/{expired.id}/announcement", json={"in_app": True})
    assert res.status_code == 400 and "deadline" in res.json()["detail"]
    state = (await client.get(f"/api/admin/jobs/{expired.id}/announcement")).json()
    assert state["can_announce"] is False and "deadline" in state["reason"]

    res = await client.post(f"/api/admin/jobs/{nobody.id}/announcement", json={"in_app": True, "eligible_only": True})
    assert res.status_code == 400 and res.json()["detail"] == "No students match this choice."
    assert (await db_session.execute(select(JobAnnouncement))).scalars().all() == []

    res = await client.post(f"/api/admin/jobs/{nobody.id}/announcement", json={"in_app": False, "email": False})
    assert res.status_code == 422
    assert (await client.post(f"/api/admin/jobs/{uuid.uuid4()}/announcement", json={"in_app": True})).status_code == 404
    assert (await db_session.execute(select(Notification))).scalars().all() == []


async def test_students_cannot_announce(client, db_session):
    _, asha, *_ = await setup_students(db_session)
    job = await make_job(db_session)
    act_as(asha)
    assert (await client.get(f"/api/admin/jobs/{job.id}/announcement")).status_code == 403
    assert (await client.post(f"/api/admin/jobs/{job.id}/announcement", json={"in_app": True})).status_code == 403
