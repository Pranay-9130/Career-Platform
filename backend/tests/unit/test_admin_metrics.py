"""Admin metrics count real rows inside the chosen time window."""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.project import Project
from app.models.usage_event import UsageEvent
from app.models.user import User, UserRole
from app.api.routes.admin_metrics import window_start
from app.services.account_deletion import anonymize_user
from app.services.usage_events import record_usage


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


async def make_user(db, email, role=UserRole.STUDENT, created_at=None, is_active=True):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test User",
                role=role, is_active=is_active, is_verified=True)
    if created_at:
        user.created_at = created_at
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


def test_window_start():
    now = datetime(2026, 12, 7, tzinfo=timezone.utc)
    assert window_start("7d", now) == now - timedelta(days=7)
    assert window_start("all", now) is None


async def test_metrics_count_rows_inside_the_window(client, db_session):
    old = datetime.now(timezone.utc) - timedelta(days=60)
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    fresh = await make_user(db_session, "new@example.com")
    stale = await make_user(db_session, "old@example.com", created_at=old, is_active=False)
    db_session.add_all([
        Project(owner_id=fresh.id, title="A", slug="a", status="Published"),
        Project(owner_id=fresh.id, title="B", slug="b", status="Submitted"),
        AuthSession(user_id=fresh.id, token_hash="h1", expires_at=datetime.now(timezone.utc) + timedelta(days=7)),
        AtsAnalysis(user_id=fresh.id, analysis_mode="general", score=70, result={}),
        AtsAnalysis(user_id=stale.id, analysis_mode="general", score=60, result={}, created_at=old),
    ])
    record_usage(db_session, "template_download", None, "templates/x.pdf")
    record_usage(db_session, "prep_download", fresh.id, "m1")
    await db_session.commit()

    act_as(admin)
    resp = await client.get("/api/admin/metrics?window=30d")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["users"] == {"total": 3, "students": 2, "new": 2, "active": 1, "disabled": 1}
    assert data["projects_by_status"] == {"Published": 1, "Submitted": 1}
    assert data["ats_scans"] == 1
    assert data["template_downloads"] == 1
    assert data["prep_downloads"] == 1

    everything = (await client.get("/api/admin/metrics?window=all")).json()
    assert everything["since"] is None
    assert everything["ats_scans"] == 2
    assert everything["users"]["new"] == 3

    assert (await client.get("/api/admin/metrics?window=1y")).status_code == 422


async def test_students_cannot_read_metrics(client, db_session):
    act_as(await make_user(db_session, "s@example.com"))
    assert (await client.get("/api/admin/metrics")).status_code == 403


async def test_unknown_usage_kind_is_rejected_and_deletion_clears_user(db_session):
    user = await make_user(db_session, "gone@example.com")
    with pytest.raises(ValueError):
        record_usage(db_session, "nope")
    record_usage(db_session, "prep_download", user.id, "m1")
    await db_session.commit()
    await anonymize_user(db_session, user)
    await db_session.commit()
    event = (await db_session.execute(select(UsageEvent))).scalar_one()
    assert event.user_id is None
