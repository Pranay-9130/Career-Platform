"""AspirePath 2.0 P0: admin totals count one clear thing each."""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.main import app
from app.models.ats_analysis import AtsAnalysis
from app.models.auth_session import AuthSession
from app.models.profile import Profile
from app.models.project import Project
from app.models.project_report import ProjectReport
from app.models.user import User, UserRole


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


def user(email, role=UserRole.STUDENT, active=True, verified=True):
    return User(email=email, hashed_password="x", full_name=email.split("@")[0], role=role,
                is_active=active, is_verified=verified)


@pytest.mark.asyncio
async def test_stats_split_users_by_role_status_and_activity(db_session):
    admin = user("admin@example.com", UserRole.ADMIN)
    s1, s2 = user("s1@example.com"), user("s2@example.com", verified=False)
    s3 = user("s3@example.com", active=False)
    c1 = user("c1@example.com", UserRole.CONTRIBUTOR)
    db_session.add_all([admin, s1, s2, s3, c1])
    await db_session.flush()
    db_session.add_all([
        Profile(user_id=s1.id, username="s1", headline="Student", university="Aurora", graduation_year=2026),
        Profile(user_id=s2.id, username="s2", headline="", university="Aurora", graduation_year=2026),
    ])
    now = datetime.now(timezone.utc)
    db_session.add_all([
        AuthSession(user_id=s1.id, token_hash="a" * 64, expires_at=now + timedelta(days=7)),
        AuthSession(user_id=s1.id, token_hash="b" * 64, expires_at=now + timedelta(days=7)),
        AuthSession(user_id=c1.id, token_hash="c" * 64, expires_at=now, created_at=now - timedelta(days=45)),
    ])
    project = Project(owner_id=s1.id, title="P", slug="p", short_description="d", status="Published")
    db_session.add(project)
    await db_session.flush()
    db_session.add_all([
        ProjectReport(project_id=project.id, reporter_id=s2.id, reason="spam", status="open"),
        ProjectReport(project_id=project.id, reporter_id=s2.id, reason="spam", status="resolved"),
    ])
    await db_session.commit()

    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_current_active_user] = lambda: admin
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            data = (await client.get("/api/admin/stats")).json()
    finally:
        app.dependency_overrides.clear()

    assert data["total_users"] == 5
    assert data["total_students"] == 4  # students and contributors, unchanged meaning
    assert (data["students_only"], data["contributors"], data["admins"]) == (3, 1, 1)
    assert data["active_accounts"] == 4
    assert data["verified_accounts"] == 4
    assert data["completed_profiles"] == 1
    assert data["active_last_30_days"] == 1
    assert data["flagged_reports"] == 1
    assert data["ats_scans"] == 0
