"""Survival Kit admin: configurable grading scales and aggregate tool usage."""
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user, get_optional_current_user
from app.core.database import Base, get_db
from app.core.rate_limiter import reset_all_limiters
from app.core.security import get_password_hash
from app.models.usage_event import UsageEvent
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

    reset_all_limiters()
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()
    reset_all_limiters()


async def make_admin(db):
    user = User(email="kit.admin@example.com", hashed_password=get_password_hash("StrongPass123!"),
                full_name="Kit Admin", role=UserRole.ADMIN, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def test_grading_scales_default_and_validation():
    assert GeneralSettings().grading_scales == [10.0, 4.0]
    assert GeneralSettings(grading_scales=[5, 10]).grading_scales == [5.0, 10.0]
    for bad in ([], [0], [101], [10, 10], [1, 2, 3, 4, 5]):
        try:
            GeneralSettings(grading_scales=bad)
        except ValueError:
            continue
        raise AssertionError(f"accepted {bad}")


async def test_admin_saves_grading_scales_and_public_reads_them(client, db_session):
    admin = await make_admin(db_session)
    app.dependency_overrides[get_current_active_user] = lambda: admin
    body = (await client.get("/api/admin/settings")).json()
    body["grading_scales"] = [10, 5]
    saved = await client.put("/api/admin/settings", json=body)
    assert saved.status_code == 200, saved.text
    assert (await client.get("/api/settings")).json()["grading_scales"] == [10.0, 5.0]


async def test_tool_use_is_recorded_and_counted_by_tool(client, db_session):
    for tool in ("cgpa", "cgpa", "attendance"):
        res = await client.post("/api/survival-kit/usage", json={"tool": tool})
        assert res.status_code == 204, res.text
    assert (await client.post("/api/survival-kit/usage", json={"tool": "unknown"})).status_code == 422
    rows = (await db_session.execute(select(UsageEvent).where(UsageEvent.kind == "kit_tool_use"))).scalars().all()
    assert sorted(r.subject for r in rows) == ["attendance", "cgpa", "cgpa"]

    admin = await make_admin(db_session)
    app.dependency_overrides[get_current_active_user] = lambda: admin
    metrics = (await client.get("/api/admin/metrics?window=7d")).json()
    assert metrics["kit_usage"] == {"cgpa": 2, "attendance": 1}


async def test_tool_use_is_rate_limited(client):
    codes = [(await client.post("/api/survival-kit/usage", json={"tool": "marks"})).status_code for _ in range(35)]
    assert 429 in codes


async def test_tool_use_never_stores_who_opened_it(client, db_session):
    signed_in = await make_admin(db_session)
    app.dependency_overrides[get_optional_current_user] = lambda: signed_in
    res = await client.post("/api/survival-kit/usage", json={"tool": "salary"})
    assert res.status_code == 204, res.text
    row = (await db_session.execute(select(UsageEvent).where(UsageEvent.subject == "salary"))).scalars().one()
    assert row.user_id is None
