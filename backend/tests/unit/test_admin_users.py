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
