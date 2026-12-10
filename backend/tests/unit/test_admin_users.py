"""Admins list, filter, disable, re-role and export user accounts."""
from datetime import datetime, timedelta, timezone

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.auth_session import AuthSession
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


async def make_user(db, email, role=UserRole.STUDENT, name="Test User", is_active=True):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name=name,
                role=role, is_active=is_active, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def test_list_filters_and_paginates(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "asha@example.com", name="Asha Rao")
    await make_user(db_session, "ben@example.com", name="Ben", is_active=False)
    await make_user(db_session, "cara@example.com", role=UserRole.CONTRIBUTOR)
    act_as(admin)

    page = (await client.get("/api/admin/users?limit=2")).json()
    assert page["total"] == 4 and len(page["items"]) == 2
    assert (await client.get("/api/admin/users?status=disabled")).json()["total"] == 1
    assert (await client.get("/api/admin/users?role=CONTRIBUTOR")).json()["items"][0]["email"] == "cara@example.com"
    found = (await client.get("/api/admin/users?search=asha")).json()
    assert [u["full_name"] for u in found["items"]] == ["Asha Rao"]
    assert (await client.get("/api/admin/users?status=weird")).status_code == 422


async def test_disable_signs_out_and_is_logged(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    student = await make_user(db_session, "s@example.com")
    db_session.add(AuthSession(user_id=student.id, token_hash="t1", expires_at=datetime.now(timezone.utc) + timedelta(days=1)))
    await db_session.commit()
    act_as(admin)

    resp = await client.patch(f"/api/admin/users/{student.id}", json={"is_active": False})
    assert resp.status_code == 200, resp.text
    assert resp.json()["is_active"] is False
    session = (await db_session.execute(select(AuthSession))).scalar_one()
    assert session.invalidated_at is not None
    log = (await db_session.execute(select(AdminAuditLog))).scalar_one()
    assert log.action == "PATCH /api/admin/users/{user_id}"

    resp = await client.patch(f"/api/admin/users/{student.id}", json={"role": "CONTRIBUTOR", "is_active": True})
    assert resp.json()["role"] == "CONTRIBUTOR" and resp.json()["is_active"] is True
    assert (await client.patch(f"/api/admin/users/{student.id}", json={})).status_code == 400


async def test_admin_guards(client, db_session, monkeypatch):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    own = await client.patch(f"/api/admin/users/{admin.id}", json={"role": "STUDENT"})
    assert own.status_code == 400 and "own account" in own.json()["detail"]

    configured = await make_user(db_session, "owner@example.com", role=UserRole.ADMIN)
    monkeypatch.setattr(settings, "ADMIN_EMAILS", ["Owner@example.com"])
    blocked = await client.patch(f"/api/admin/users/{configured.id}", json={"is_active": False})
    assert blocked.status_code == 400 and "server settings" in blocked.json()["detail"]

    # The acting admin always remains, so demoting another admin is allowed.
    monkeypatch.setattr(settings, "ADMIN_EMAILS", [])
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    assert (await client.patch(f"/api/admin/users/{configured.id}", json={"role": "STUDENT"})).status_code == 200


async def test_export_is_csv_and_neutralises_formulas(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "evil@example.com", name="=HYPERLINK(1)")
    act_as(admin)
    resp = await client.get("/api/admin/users/export?role=STUDENT")
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    lines = resp.text.strip().splitlines()
    assert lines[0].startswith("Name,Email,Role")
    assert len(lines) == 2 and lines[1].startswith("'=HYPERLINK(1)")


async def test_students_cannot_manage_users(client, db_session):
    student = await make_user(db_session, "s@example.com")
    act_as(student)
    assert (await client.get("/api/admin/users")).status_code == 403
    assert (await client.patch(f"/api/admin/users/{student.id}", json={"role": "ADMIN"})).status_code == 403


async def test_admin_sees_a_student_profile_and_activity(client, db_session):
    from app.models.ats_analysis import AtsAnalysis
    from app.models.career_discovery import StudentCareerDiscovery
    from app.models.job import Job
    from app.models.job_application import JobApplication
    from app.models.profile import Profile
    from app.models.project import Project
    from app.models.resume import Resume
    from app.models.skill_intelligence import StudentSkill, StudentTargetRole
    from app.models.usage_event import UsageEvent

    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    student = await make_user(db_session, "asha@example.com", name="Asha Rao")
    other = await make_user(db_session, "ben@example.com", name="Ben")
    db_session.add(Profile(user_id=student.id, username="asha", university="Example University",
                           degree="B.Tech", graduation_year=2026, github_url="https://github.com/asha"))
    job = Job(title="Intern", company_name="Example Labs", description="Build things.",
              location="Remote", job_type="Internship", work_mode="Remote", application_method="INTERNAL")
    db_session.add(job)
    await db_session.flush()
    db_session.add_all([
        Project(owner_id=student.id, title="Weather App", slug="weather-app", status="Published"),
        Project(owner_id=student.id, title="Todo App", slug="todo-app", status="Submitted"),
        Project(owner_id=other.id, title="Other", slug="other", status="Published"),
        JobApplication(user_id=student.id, job_id=job.id, company_name="Example Labs", position_title="Intern",
                       status="Interviewing"),
        JobApplication(user_id=student.id, company_name="Elsewhere", position_title="Analyst", status="Applied"),
        Resume(user_id=student.id, title="Main", template_id="classic"),
        AtsAnalysis(user_id=student.id, analysis_mode="general", score=71, result={"secret": "resume text"}),
        AtsAnalysis(user_id=other.id, analysis_mode="general", score=40, result={}),
        UsageEvent(kind="prep_download", user_id=student.id, subject="m1"),
        UsageEvent(kind="prep_download", user_id=other.id, subject="m1"),
        UsageEvent(kind="template_download", user_id=student.id, subject="t1"),
        StudentCareerDiscovery(user_id=student.id, status="completed", assessment_answers={"q1": "B"}),
        StudentTargetRole(user_id=student.id, target_role="Data Analyst"),
        StudentSkill(user_id=student.id, skill_name="SQL", normalized_name="sql"),
        StudentSkill(user_id=student.id, skill_name="Excel", normalized_name="excel"),
    ])
    await db_session.commit()
    act_as(admin)

    res = await client.get(f"/api/admin/users/{student.id}")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["email"] == "asha@example.com" and body["full_name"] == "Asha Rao"
    assert body["profile"]["university"] == "Example University"
    assert body["profile"]["graduation_year"] == 2026
    assert body["profile"]["username"] == "asha"
    activity = body["activity"]
    assert activity["projects_total"] == 2
    assert activity["projects_by_status"] == {"Published": 1, "Submitted": 1}
    assert activity["applications_total"] == 2 and activity["internal_applications"] == 1
    assert activity["resumes"] == 1
    assert activity["ats_scans"] == 1 and activity["last_ats_score"] == 71
    assert activity["placement_downloads"] == 1
    assert activity["career_discovery_status"] == "completed"
    assert activity["target_role"] == "Data Analyst"
    assert activity["skills_tracked"] == 2
    assert [p["title"] for p in body["recent_projects"]] and len(body["recent_projects"]) == 2
    internal = {a["company_name"]: a["internal"] for a in body["recent_applications"]}
    assert internal == {"Example Labs": True, "Elsewhere": False}

    # Counts and statuses only: nothing private leaks into the admin view.
    text = res.text
    for private in ("hashed_password", "resume text", "assessment_answers", "StrongPass"):
        assert private not in text


async def test_profile_view_handles_missing_and_new_users(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    fresh = await make_user(db_session, "new@example.com", name="New Person")
    act_as(admin)

    body = (await client.get(f"/api/admin/users/{fresh.id}")).json()
    assert body["profile"] is None
    assert body["activity"]["projects_total"] == 0
    assert body["activity"]["career_discovery_status"] == "not_started"
    assert body["activity"]["last_ats_score"] is None
    assert body["recent_projects"] == [] and body["recent_applications"] == []

    missing = await client.get("/api/admin/users/00000000-0000-0000-0000-000000000000")
    assert missing.status_code == 404

    student = await make_user(db_session, "s@example.com")
    act_as(student)
    assert (await client.get(f"/api/admin/users/{fresh.id}")).status_code == 403
