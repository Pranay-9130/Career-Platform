"""Admins see and manage the applications students send through AspirePath (internal applications)."""
import uuid

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.job import Job
from app.models.job_application import JobApplication
from app.models.notification import Notification
from app.models.profile import Profile
from app.models.user import User, UserRole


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


async def make_user(db, email, name, role=UserRole.STUDENT, year=None, university=None):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name=name,
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.flush()
    if role == UserRole.STUDENT:
        db.add(Profile(user_id=user.id, username=email.split("@")[0], graduation_year=year, university=university))
    await db.commit()
    return user


async def make_job(db, title="Data Intern", company="Example Labs", method="INTERNAL"):
    job = Job(title=title, company_name=company, description="Work on dashboards.", application_method=method)
    db.add(job)
    await db.commit()
    return job


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def apply(db, user, job, status="Applied"):
    row = JobApplication(user_id=user.id, job_id=job.id, company_name=job.company_name,
                         position_title=job.title, status=status)
    db.add(row)
    await db.commit()
    return row


async def test_admin_lists_filters_and_counts_applicants(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    asha = await make_user(db_session, "asha@example.com", "Asha Rao", year=2026, university="Example University")
    ben = await make_user(db_session, "ben@example.com", "Ben Das", year=2025)
    cara = await make_user(db_session, "cara@example.com", "Cara Lee")
    job = await make_job(db_session)
    other_job = await make_job(db_session, title="Web Intern")
    await apply(db_session, asha, job)
    await apply(db_session, ben, job, status="Interviewing")
    await apply(db_session, cara, job, status="Saved")  # only planning to apply, not an application
    await apply(db_session, cara, other_job)
    # A personal tracker entry with no platform job is not anyone's applicant.
    db_session.add(JobApplication(user_id=asha.id, company_name="Elsewhere", position_title="Analyst"))
    await db_session.commit()
    act_as(admin)

    res = await client.get(f"/api/admin/jobs/{job.id}/applicants")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["job"]["title"] == "Data Intern"
    assert body["total"] == 2
    assert {a["email"] for a in body["items"]} == {"asha@example.com", "ben@example.com"}
    asha_row = next(a for a in body["items"] if a["email"] == "asha@example.com")
    assert asha_row["full_name"] == "Asha Rao"
    assert asha_row["university"] == "Example University" and asha_row["graduation_year"] == 2026
    assert asha_row["username"] == "asha"
    assert body["status_counts"] == {"Applied": 1, "Interviewing": 1, "Offer": 0, "Rejected": 0}

    only = (await client.get(f"/api/admin/jobs/{job.id}/applicants", params={"status": "Interviewing"})).json()
    assert [a["email"] for a in only["items"]] == ["ben@example.com"]
    found = (await client.get(f"/api/admin/jobs/{job.id}/applicants", params={"search": "ASHA"})).json()
    assert [a["full_name"] for a in found["items"]] == ["Asha Rao"]
    paged = (await client.get(f"/api/admin/jobs/{job.id}/applicants", params={"limit": 1})).json()
    assert paged["total"] == 2 and len(paged["items"]) == 1

    counts = (await client.get("/api/admin/jobs/applicant-counts")).json()
    assert counts == {str(job.id): 2, str(other_job.id): 1}

    assert (await client.get(f"/api/admin/jobs/{uuid.uuid4()}/applicants")).status_code == 404
    assert (await client.get(f"/api/admin/jobs/{job.id}/applicants", params={"status": "Saved"})).status_code == 422


async def test_status_change_tells_the_student_and_is_logged(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    asha = await make_user(db_session, "asha@example.com", "Asha Rao")
    job = await make_job(db_session)
    row = await apply(db_session, asha, job)
    row_id = row.id
    act_as(admin)

    res = await client.patch(f"/api/admin/job-applications/{row_id}", json={"status": "Interviewing"})
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "Interviewing"
    await db_session.refresh(row)
    assert row.status == "Interviewing"

    notes = (await db_session.execute(select(Notification).where(Notification.user_id == asha.id))).scalars().all()
    assert len(notes) == 1
    assert "Data Intern" in notes[0].title and "Example Labs" in notes[0].title
    assert "Interviewing" in notes[0].message
    assert notes[0].link_url == "/applications"

    # Same status again: nothing new for the student.
    assert (await client.patch(f"/api/admin/job-applications/{row_id}", json={"status": "Interviewing"})).status_code == 200
    assert len((await db_session.execute(select(Notification))).scalars().all()) == 1

    assert (await client.patch(f"/api/admin/job-applications/{row_id}", json={"status": "Saved"})).status_code == 422
    assert (await client.patch(f"/api/admin/job-applications/{uuid.uuid4()}", json={"status": "Offer"})).status_code == 404

    log = (await db_session.execute(select(AdminAuditLog))).scalars().all()
    assert [entry.action for entry in log] == ["PATCH /api/admin/job-applications/{application_id}"] * 2


async def test_personal_tracker_entries_cannot_be_changed_by_admins(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    asha = await make_user(db_session, "asha@example.com", "Asha Rao")
    row = JobApplication(user_id=asha.id, company_name="Elsewhere", position_title="Analyst")
    db_session.add(row)
    await db_session.commit()
    act_as(admin)
    res = await client.patch(f"/api/admin/job-applications/{row.id}", json={"status": "Offer"})
    assert res.status_code == 404


async def test_export_is_csv_and_formula_safe(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    evil = await make_user(db_session, "evil@example.com", "=HYPERLINK(1)", year=2026)
    job = await make_job(db_session)
    await apply(db_session, evil, job)
    act_as(admin)

    res = await client.get(f"/api/admin/jobs/{job.id}/applicants/export")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/csv")
    assert "attachment" in res.headers["content-disposition"]
    lines = res.text.strip().splitlines()
    assert lines[0] == "Name,Email,University,Batch,Status,Applied on"
    assert lines[1].startswith("'=HYPERLINK(1),evil@example.com")


async def test_students_cannot_see_applicants(client, db_session):
    asha = await make_user(db_session, "asha@example.com", "Asha Rao")
    job = await make_job(db_session)
    row = await apply(db_session, asha, job)
    act_as(asha)
    assert (await client.get(f"/api/admin/jobs/{job.id}/applicants")).status_code == 403
    assert (await client.get("/api/admin/jobs/applicant-counts")).status_code == 403
    assert (await client.get(f"/api/admin/jobs/{job.id}/applicants/export")).status_code == 403
    assert (await client.patch(f"/api/admin/job-applications/{row.id}", json={"status": "Offer"})).status_code == 403
