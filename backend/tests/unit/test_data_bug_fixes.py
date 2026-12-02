"""Regression tests for data persistence and query bugs."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import create_access_token, get_password_hash
from app.models.user import User, UserRole
from app.services.career_discovery_service import CareerDiscoveryService

# Another test module swaps this for a mock without restoring it; keep the real one.
_REAL_GET_OR_CREATE_DISCOVERY = CareerDiscoveryService.__dict__["get_or_create_discovery"]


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


async def _user(db, email, role=UserRole.STUDENT, full_name=None):
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name=full_name or email.split("@")[0].title(),
        role=role,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


def _auth(user):
    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role.value})
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_roadmap_stage_status_is_persisted(client, db_session, monkeypatch):
    from app.models.career_discovery import StudentCareerDiscovery

    monkeypatch.setattr(CareerDiscoveryService, "get_or_create_discovery", _REAL_GET_OR_CREATE_DISCOVERY)

    student = await _user(db_session, "roadmap@test.com")
    student_id = student.id
    db_session.add(StudentCareerDiscovery(
        user_id=student.id,
        status="completed",
        current_step=1,
        roadmap_progress=[
            {"stage_id": 1, "title": "Basics", "status": "pending"},
            {"stage_id": 2, "title": "Projects", "status": "pending"},
        ],
    ))
    await db_session.commit()

    resp = await client.post(
        "/api/career-discovery/update-roadmap",
        json={"stage_id": 2, "status": "completed"},
        headers=_auth(student),
    )
    assert resp.status_code == 200
    assert resp.json()["roadmap"][1]["status"] == "completed"

    db_session.expire_all()
    stored = (await db_session.scalars(
        select(StudentCareerDiscovery).where(StudentCareerDiscovery.user_id == student_id)
    )).one()
    assert stored.roadmap_progress[1]["status"] == "completed"
    assert stored.roadmap_progress[0]["status"] == "pending"


@pytest.mark.asyncio
async def test_saving_target_role_keeps_learning_progress(client, db_session):
    from app.models.skill_intelligence import StudentTargetRole

    student = await _user(db_session, "target@test.com")
    db_session.add(StudentTargetRole(
        user_id=student.id,
        target_role="Backend Developer",
        experience_level="Student / Entry Level",
        preferences={
            "resource_progress": {"https://docs.test/a": {"status": "completed"}},
            "previous_match_percentage": 40.0,
            "current_match_percentage": 55.0,
        },
    ))
    await db_session.commit()

    resp = await client.put(
        "/api/skill-intelligence/target-role",
        json={"target_role": "Data Analyst", "preferences": {"work_mode": "remote"}},
        headers=_auth(student),
    )
    assert resp.status_code == 200
    prefs = resp.json()["preferences"]
    assert prefs["work_mode"] == "remote"
    assert prefs["resource_progress"] == {"https://docs.test/a": {"status": "completed"}}
    assert prefs["current_match_percentage"] == 55.0


@pytest.mark.asyncio
async def test_skill_batch_with_duplicate_names_is_deduplicated(client, db_session):
    student = await _user(db_session, "dupskills@test.com")

    resp = await client.post(
        "/api/skill-intelligence/skills",
        json={"skills": [{"skill_name": "Python"}, {"skill_name": "python"}]},
        headers=_auth(student),
    )
    assert resp.status_code == 201
    assert len(resp.json()) == 1

    listed = await client.get("/api/skill-intelligence/skills", headers=_auth(student))
    assert [s["skill_name"] for s in listed.json()] == ["Python"]


@pytest.mark.asyncio
async def test_renaming_skill_onto_existing_skill_returns_conflict(client, db_session):
    student = await _user(db_session, "renameskill@test.com")
    created = await client.post(
        "/api/skill-intelligence/skills",
        json={"skills": [{"skill_name": "Python"}, {"skill_name": "Rust"}]},
        headers=_auth(student),
    )
    rust = next(s for s in created.json() if s["skill_name"].lower() == "rust")

    resp = await client.put(
        f"/api/skill-intelligence/skills/{rust['id']}",
        json={"skill_name": "python"},
        headers=_auth(student),
    )
    assert resp.status_code == 409

    same = await client.put(
        f"/api/skill-intelligence/skills/{rust['id']}",
        json={"skill_name": "rust", "notes": "same skill"},
        headers=_auth(student),
    )
    assert same.status_code == 200
