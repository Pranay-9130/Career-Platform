"""Admins feature, unpublish, republish and recategorize live projects."""
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.project_categories import PROJECT_CATEGORIES
from app.core.security import get_password_hash
from app.models.notification import Notification
from app.models.project import Project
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


async def make_user(db, email, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Owner Name",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


async def make_project(db, owner, slug, status="Published"):
    project = Project(owner_id=owner.id, title=slug.title(), slug=slug, status=status)
    db.add(project)
    await db.commit()
    return project


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def test_feature_puts_project_first_in_discovery(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    owner = await make_user(db_session, "owner@example.com")
    first = await make_project(db_session, owner, "first")
    await make_project(db_session, owner, "second")
    act_as(admin)

    resp = await client.patch(f"/api/admin/project-catalog/{first.id}", json={"is_featured": True})
    assert resp.status_code == 200, resp.text
    assert resp.json()["is_featured"] is True and resp.json()["owner_name"] == "Owner Name"

    listing = (await client.get("/api/projects")).json()
    assert listing["items"][0]["slug"] == "first" and listing["items"][0]["is_featured"] is True
    only = (await client.get("/api/projects?featured=true")).json()
    assert [p["slug"] for p in only["items"]] == ["first"]
    catalog = (await client.get("/api/admin/project-catalog?featured=true")).json()
    assert catalog["total"] == 1


async def test_unpublish_hides_unfeatures_and_notifies(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    owner = await make_user(db_session, "owner@example.com")
    project = await make_project(db_session, owner, "hidden")
    act_as(admin)
    await client.patch(f"/api/admin/project-catalog/{project.id}", json={"is_featured": True})

    resp = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"status": "Unpublished", "note": "Broken repo"})
    assert resp.json()["status"] == "Unpublished" and resp.json()["is_featured"] is False
    assert (await client.get("/api/projects")).json()["total"] == 0
    note = (await db_session.execute(select(Notification))).scalar_one()
    assert note.user_id == owner.id and "Broken repo" in note.message

    bad = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"is_featured": True})
    assert bad.status_code == 400
    back = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"status": "Published"})
    assert back.json()["status"] == "Published"
    assert (await client.get("/api/admin/project-catalog?status=all")).json()["total"] == 1


async def test_category_change_uses_the_list(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    owner = await make_user(db_session, "owner@example.com")
    project = await make_project(db_session, owner, "cat")
    draft = await make_project(db_session, owner, "draft", status="Draft")
    act_as(admin)

    assert (await client.get("/api/projects/categories")).json() == list(PROJECT_CATEGORIES)
    ok = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"domain": "Cybersecurity"})
    assert ok.json()["domain"] == "Cybersecurity"
    assert (await client.patch(f"/api/admin/project-catalog/{project.id}", json={"domain": "Cooking"})).status_code == 400
    assert (await client.patch(f"/api/admin/project-catalog/{project.id}", json={})).status_code == 400
    assert (await client.patch(f"/api/admin/project-catalog/{draft.id}", json={"is_featured": True})).status_code == 404


async def test_students_cannot_use_catalog(client, db_session):
    act_as(await make_user(db_session, "s@example.com"))
    assert (await client.get("/api/admin/project-catalog")).status_code == 403
