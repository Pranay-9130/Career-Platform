"""Admin monitoring reports uptime, database state and recent failures."""
import re
from pathlib import Path

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.api.routes.admin_monitoring import EXPECTED_MIGRATION
from app.core.database import Base, get_db
from app.core.monitoring import RequestMonitor, monitor, route_template
from app.core.security import get_password_hash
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
    monitor.reset()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def make_user(db, email, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def test_monitor_counts_and_keeps_recent_failures():
    m = RequestMonitor()
    m.record("GET", "/api/projects", 200, 20)
    m.record("GET", "/api/projects/{slug}", 404, 10)
    m.record("POST", "/api/projects", 500, 30)
    m.record("GET", "/api/jobs", 200, 900)
    snap = m.snapshot()
    assert (snap["requests"], snap["client_errors"], snap["server_errors"]) == (4, 1, 1)
    assert snap["recent_errors"][0]["route"] == "/api/projects" and snap["recent_errors"][0]["status"] == 500
    assert snap["recent_slow"][0]["route"] == "/api/jobs"
    for _ in range(80):
        m.record("GET", "/api/x", 503, 1)
    assert len(m.snapshot()["recent_errors"]) == 50


def test_route_template_falls_back_to_path():
    assert route_template({}, "/api/raw") == "/api/raw"

    class Route:
        path = "/projects/{slug}"

    assert route_template({"route": Route()}, "/api/projects/abc") == "/api/projects/{slug}"


def test_expected_migration_matches_the_validator():
    script = Path(__file__).resolve().parents[2] / "scripts" / "validate_migrations.py"
    head = re.search(r'EXPECTED_HEAD = "([0-9a-f]+)"', script.read_text()).group(1)
    assert EXPECTED_MIGRATION == head


async def test_report_uses_route_templates(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    assert (await client.get("/api/projects/no-such-project")).status_code == 404
    app.dependency_overrides[get_current_active_user] = lambda: admin
    resp = await client.get("/api/admin/monitoring")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["database"]["ok"] is True
    assert data["database"]["migration"] is None  # tests build tables without Alembic
    assert data["requests"] >= 1 and data["client_errors"] >= 1
    assert data["uptime_seconds"] >= 0
    assert set(data["email"]) == {"ok", "provider", "sender", "problem"}


async def test_students_cannot_read_monitoring(client, db_session):
    student = await make_user(db_session, "s@example.com")
    app.dependency_overrides[get_current_active_user] = lambda: student
    assert (await client.get("/api/admin/monitoring")).status_code == 403


def test_email_status_flags_the_resend_test_sender(monkeypatch):
    from app.core.config import settings
    from app.services.email_service import RESEND_TEST_SENDER, EmailService

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    monkeypatch.setattr(settings, "EMAIL_API_KEY", "re_test")
    monkeypatch.setattr(settings, "EMAIL_FROM", "noreply@careerplatform.com")
    status = EmailService.delivery_status()
    assert status["ok"] is False and status["sender"] == RESEND_TEST_SENDER
    assert "account owner" in status["problem"]

    monkeypatch.setattr(settings, "EMAIL_FROM", "AspirePath <noreply@aspirespath.com>")
    assert EmailService.delivery_status() == {
        "ok": True, "provider": "resend", "sender": "AspirePath <noreply@aspirespath.com>", "problem": None,
    }

    monkeypatch.setattr(settings, "EMAIL_API_KEY", "")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    assert "EMAIL_API_KEY" in EmailService.delivery_status()["problem"]
