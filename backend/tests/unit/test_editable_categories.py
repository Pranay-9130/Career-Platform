"""Admins edit the project category list from Settings; discovery and the catalog follow it."""
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.project_categories import PROJECT_CATEGORIES
from app.core.security import get_password_hash
from app.models.project import Project
from app.models.user import User, UserRole
from app.services.platform_settings import GeneralSettings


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


async def make_user(db, email, role):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Cat User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def test_category_list_defaults_and_validation():
    assert GeneralSettings().project_categories == list(PROJECT_CATEGORIES)
    cleaned = GeneralSettings(project_categories=["  Web Development ", "Robotics"]).project_categories
    assert cleaned == ["Web Development", "Robotics"]
    for bad in ([], ["Web", "web"], ["x"], ["y" * 61], ["ok name"] * 2):
        try:
            GeneralSettings(project_categories=bad)
        except ValueError:
            continue
        raise AssertionError(f"accepted {bad}")


async def test_saved_categories_drive_discovery_and_catalog(client, db_session):
    admin = await make_user(db_session, "cat.admin@example.com", UserRole.ADMIN)
    owner = await make_user(db_session, "cat.owner@example.com", UserRole.STUDENT)
    project = Project(title="Robot arm", slug="robot-arm", short_description="Arm", owner_id=owner.id,
                      domain="Web Development", status="Published")
    db_session.add(project)
    await db_session.commit()

    app.dependency_overrides[get_current_active_user] = lambda: admin
    body = (await client.get("/api/admin/settings")).json()
    body["project_categories"] = ["Robotics", "Web Development"]
    assert (await client.put("/api/admin/settings", json=body)).status_code == 200

    assert (await client.get("/api/projects/categories")).json() == ["Robotics", "Web Development"]
    moved = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"domain": "Robotics"})
    assert moved.status_code == 200, moved.text
    gone = await client.patch(f"/api/admin/project-catalog/{project.id}", json={"domain": "Game Development"})
    assert gone.status_code == 400
