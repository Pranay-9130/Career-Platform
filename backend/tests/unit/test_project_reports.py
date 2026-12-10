"""Students report a published project; admins review and resolve the report."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.project import Project
from app.models.project_report import ProjectReport
from app.models.user import User, UserRole
from app.services.account_deletion import anonymize_user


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


async def make_user(db, email, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


async def make_project(db, owner, slug="weather-app", status="Published"):
    project = Project(owner_id=owner.id, title="Weather App", slug=slug, status=status)
    db.add(project)
    await db.commit()
    return project


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def test_student_reports_a_published_project_once(client, db_session):
    owner = await make_user(db_session, "owner@example.com")
    reporter = await make_user(db_session, "reporter@example.com")
    await make_project(db_session, owner)
    act_as(reporter)

    resp = await client.post("/api/projects/weather-app/report", json={"reason": "copied", "details": "Same as repo X."})
    assert resp.status_code == 201, resp.text
    assert resp.json()["status"] == "open"

    again = await client.post("/api/projects/weather-app/report", json={"reason": "spam"})
    assert again.status_code == 409

    bad = await client.post("/api/projects/weather-app/report", json={"reason": "nope"})
    assert bad.status_code == 422


async def test_cannot_report_own_hidden_or_missing_project(client, db_session):
    owner = await make_user(db_session, "owner@example.com")
    await make_project(db_session, owner)
    await make_project(db_session, owner, slug="draft-one", status="Draft")
    act_as(owner)
    assert (await client.post("/api/projects/weather-app/report", json={"reason": "spam"})).status_code == 400
    other = await make_user(db_session, "other@example.com")
    act_as(other)
    assert (await client.post("/api/projects/draft-one/report", json={"reason": "spam"})).status_code == 404
    assert (await client.post("/api/projects/nothing/report", json={"reason": "spam"})).status_code == 404


async def test_admin_lists_and_resolves_reports(client, db_session):
    owner = await make_user(db_session, "owner@example.com")
    reporter = await make_user(db_session, "reporter@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project = await make_project(db_session, owner)
    act_as(reporter)
    await client.post("/api/projects/weather-app/report", json={"reason": "broken_link"})

    act_as(reporter)
    assert (await client.get("/api/admin/project-reports")).status_code == 403

    act_as(admin)
    listing = (await client.get("/api/admin/project-reports")).json()
    assert listing["total"] == 1
    item = listing["items"][0]
    assert item["project_title"] == "Weather App"
    assert item["project_slug"] == "weather-app"
    assert item["reason"] == "broken_link"

    done = await client.post(
        f"/api/admin/project-reports/{item['id']}/resolve",
        json={"action": "unpublish", "note": "Repo is gone."},
    )
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "resolved"
    await db_session.refresh(project)
    assert project.status == "Unpublished"
    assert (await client.get("/api/admin/project-reports")).json()["total"] == 0
    closed = (await client.get("/api/admin/project-reports", params={"status": "resolved"})).json()
    assert closed["total"] == 1

    again = await client.post(f"/api/admin/project-reports/{item['id']}/resolve", json={"action": "dismiss"})
    assert again.status_code == 409


async def test_deleting_a_reporter_keeps_the_report_without_them(db_session):
    owner = await make_user(db_session, "owner@example.com")
    reporter = await make_user(db_session, "reporter@example.com")
    project = await make_project(db_session, owner)
    db_session.add(ProjectReport(project_id=project.id, reporter_id=reporter.id, reason="spam"))
    await db_session.commit()

    await anonymize_user(db_session, reporter)
    await db_session.commit()
    report = (await db_session.execute(select(ProjectReport))).scalar_one()
    assert report.reporter_id is None


async def test_unpublish_from_a_report_tells_the_owner_and_drops_featured(client, db_session):
    from app.models.notification import Notification

    owner = await make_user(db_session, "owner@example.com")
    reporter = await make_user(db_session, "reporter@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project = await make_project(db_session, owner)
    project.is_featured = True
    other = await make_project(db_session, owner, slug="todo-app")
    await db_session.commit()
    act_as(reporter)
    await client.post("/api/projects/weather-app/report", json={"reason": "broken_link"})
    await client.post("/api/projects/todo-app/report", json={"reason": "spam"})

    act_as(admin)
    items = {i["project_slug"]: i for i in (await client.get("/api/admin/project-reports")).json()["items"]}
    res = await client.post(
        f"/api/admin/project-reports/{items['weather-app']['id']}/resolve",
        json={"action": "unpublish", "note": "Internal: checked twice."},
    )
    assert res.status_code == 200, res.text
    await db_session.refresh(project)
    assert project.status == "Unpublished" and project.is_featured is False

    notes = (await db_session.execute(select(Notification).where(Notification.user_id == owner.id))).scalars().all()
    assert len(notes) == 1
    assert "Weather App" in notes[0].title
    assert "Broken link or missing code" in notes[0].message
    # The admin note is internal and never reaches the owner.
    assert "checked twice" not in notes[0].message
    assert notes[0].link_url == "/my-projects"

    # Closing a report without unpublishing sends nothing.
    await client.post(f"/api/admin/project-reports/{items['todo-app']['id']}/resolve", json={"action": "dismiss"})
    await db_session.refresh(other)
    assert other.status == "Published"
    count = len((await db_session.execute(select(Notification))).scalars().all())
    assert count == 1
