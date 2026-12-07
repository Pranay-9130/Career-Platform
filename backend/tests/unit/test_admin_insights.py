"""Admin insights: aggregate Career Discovery and Skill Intelligence numbers, no student details."""
from datetime import datetime, timedelta, timezone

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.career_discovery import StudentCareerDiscovery
from app.models.skill_intelligence import StudentSkill, StudentTargetRole
from app.models.user import User, UserRole
from app.api.routes.admin_insights import count_top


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
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Insight User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def role(name):
    return {"primary_role": {"role_name": name, "match_percentage": 70}, "recommended_roles": []}


def test_count_top_merges_case_and_limits():
    assert count_top([["Web", "AI"], ["web "], None, ["Web"], "bad"], limit=1) == [{"name": "Web", "count": 3}]
    assert count_top([], limit=5) == []


async def test_insights_aggregate_inside_window(client, db_session):
    now = datetime.now(timezone.utc)
    users = [await make_user(db_session, f"s{i}@example.com") for i in range(4)]
    db_session.add_all([
        StudentCareerDiscovery(user_id=users[0].id, status="completed", technical_interests=["Web Development", "AI"],
                               skill_level="beginner", recommendations=role("Frontend Developer"), completed_at=now),
        StudentCareerDiscovery(user_id=users[1].id, status="completed", technical_interests=["Web Development"],
                               skill_level="intermediate", recommendations=role("Frontend Developer"), completed_at=now),
        StudentCareerDiscovery(user_id=users[2].id, status="questionnaire_in_progress", technical_interests=["AI"],
                               skill_level="beginner"),
        StudentCareerDiscovery(user_id=users[3].id, status="completed", technical_interests=["Cloud"],
                               recommendations=role("DevOps Engineer"), completed_at=now - timedelta(days=60),
                               created_at=now - timedelta(days=60)),
        StudentSkill(user_id=users[0].id, skill_name="Python", normalized_name="python"),
        StudentSkill(user_id=users[1].id, skill_name="python", normalized_name="python"),
        StudentSkill(user_id=users[1].id, skill_name="React", normalized_name="react"),
        StudentTargetRole(user_id=users[0].id, target_role="Data Analyst"),
        StudentTargetRole(user_id=users[1].id, target_role="Data Analyst"),
    ])
    await db_session.commit()

    admin = await make_user(db_session, "insight.admin@example.com", UserRole.ADMIN)
    app.dependency_overrides[get_current_active_user] = lambda: admin
    res = await client.get("/api/admin/insights?window=30d")
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["discovery"] == {"started": 3, "completed": 2, "completion_rate": 66.7}
    assert data["top_interests"] == [{"name": "AI", "count": 2}, {"name": "Web Development", "count": 2}]
    assert data["top_recommended_roles"] == [{"name": "Frontend Developer", "count": 2}]
    assert data["skill_levels"] == {"beginner": 2, "intermediate": 1}
    assert data["top_skills"][0] == {"name": "Python", "count": 2}
    assert data["top_target_roles"] == [{"name": "Data Analyst", "count": 2}]
    text = res.text
    assert "example.com" not in text and str(users[0].id) not in text

    all_time = (await client.get("/api/admin/insights?window=all")).json()
    assert all_time["discovery"]["completed"] == 3


async def test_students_cannot_read_insights(client, db_session):
    student = await make_user(db_session, "nosy@example.com")
    app.dependency_overrides[get_current_active_user] = lambda: student
    assert (await client.get("/api/admin/insights")).status_code == 403
