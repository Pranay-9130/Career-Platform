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


async def _project(db, owner, slug, status="Submitted", **extra):
    from app.models.project import Project

    project = Project(
        owner_id=owner.id,
        title=extra.pop("title", slug.replace("-", " ").title()),
        slug=slug,
        domain="Web Development",
        short_description="Project used by data bug regression tests",
        status=status,
        **extra,
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return project


@pytest.mark.asyncio
async def test_moderation_only_allowed_for_projects_awaiting_review(client, db_session):
    from datetime import datetime, timezone

    admin = await _user(db_session, "mod-admin@test.com", role=UserRole.ADMIN)
    student = await _user(db_session, "mod-student@test.com")
    original = datetime(2026, 1, 5, tzinfo=timezone.utc)
    published = await _project(db_session, student, "already-live", status="Published", published_at=original)
    draft = await _project(db_session, student, "still-draft", status="Draft")
    changes = await _project(db_session, student, "needs-changes", status="Changes Requested")
    published_id, draft_id, changes_id = published.id, draft.id, changes.id
    admin_headers = _auth(admin)

    for project_id in (published_id, draft_id):
        resp = await client.post(
            f"/api/admin/projects/{project_id}/moderate",
            json={"action": "approve"},
            headers=admin_headers,
        )
        assert resp.status_code == 409

    db_session.expire_all()
    from app.models.project import Project
    live = (await db_session.scalars(select(Project).where(Project.id == published_id))).one()
    assert live.status == "Published"
    assert live.published_at.replace(tzinfo=timezone.utc) == original

    resp = await client.post(
        f"/api/admin/projects/{changes_id}/moderate",
        json={"action": "approve"},
        headers=admin_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "Published"


@pytest.mark.asyncio
async def test_admin_student_list_is_paged_searched_in_sql_and_read_only(client, db_session):
    from app.models.profile import Profile

    admin = await _user(db_session, "list-admin@test.com", role=UserRole.ADMIN)
    headers = _auth(admin)
    for i in range(3):
        await _user(db_session, f"plain{i}@test.com", full_name=f"Plain Student {i}")
    campus = await _user(db_session, "campus@test.com", full_name="Campus Student")
    db_session.add(Profile(user_id=campus.id, username="campus", university="Northfield Institute"))
    await db_session.commit()

    resp = await client.get("/api/admin/students", params={"search": "northfield"}, headers=headers)
    assert resp.status_code == 200
    assert [s["email"] for s in resp.json()] == ["campus@test.com"]

    resp = await client.get("/api/admin/students", params={"limit": 2}, headers=headers)
    assert resp.status_code == 200
    assert len(resp.json()) == 2

    resp = await client.get("/api/admin/students", params={"limit": 100000}, headers=headers)
    assert resp.status_code == 422

    profiles = (await db_session.scalars(select(Profile))).all()
    assert [p.username for p in profiles] == ["campus"]


@pytest.mark.asyncio
async def test_project_suggestions_are_limited(client, db_session):
    student = await _user(db_session, "suggest@test.com")
    for i in range(4):
        await _project(db_session, student, f"react-app-{i}", status="Published", tech_stack=["React", "Node.js"])
    await _project(db_session, student, "draft-react", status="Draft", tech_stack=["React"])
    await _project(db_session, student, "cobol-only", status="Published", tech_stack=["COBOL"])
    headers = _auth(student)

    resp = await client.get(
        "/api/skill-intelligence/project-suggestions",
        params={"target_role": "Frontend Developer"},
        headers=headers,
    )
    assert resp.status_code == 200
    slugs = {p["slug"] for p in resp.json()}
    assert slugs == {f"react-app-{i}" for i in range(4)}

    resp = await client.get(
        "/api/skill-intelligence/project-suggestions",
        params={"target_role": "Frontend Developer", "limit": 2},
        headers=headers,
    )
    assert resp.status_code == 200
    assert len(resp.json()) == 2


@pytest.mark.asyncio
async def test_portfolio_contributors_matched_by_profile_username_only(client, db_session):
    from app.models.profile import Profile

    alice = await _user(db_session, "alice@test.com", full_name="Alex Morgan")
    bob = await _user(db_session, "bob@test.com", full_name="Bob Lee")
    db_session.add(Profile(user_id=alice.id, username="alexm", github_url="https://github.com/alexm"))
    db_session.add(Profile(user_id=bob.id, username="boblee"))
    await db_session.commit()

    await _project(db_session, bob, "real-collab", status="Published",
                   contributors=[{"name": "Someone", "profile_username": "alexm", "role": "Backend"}])
    await _project(db_session, bob, "same-name-stranger", status="Published",
                   contributors=[{"name": "Alex Morgan", "role": "Designer"}])
    await _project(db_session, bob, "plain-string-name", status="Published",
                   contributors=["Alex Morgan", "alexm"])
    await _project(db_session, bob, "typed-github-handle", status="Published",
                   contributors=[{"name": "X", "github_username": "alexm"}])
    await _project(db_session, bob, "draft-collab", status="Draft",
                   contributors=[{"name": "Someone", "profile_username": "alexm"}])

    resp = await client.get("/api/users/public/alexm")
    assert resp.status_code == 200
    projects = {p["slug"]: p["role"] for p in resp.json()["projects"]}
    assert projects == {"real-collab": "Backend"}


@pytest.mark.asyncio
async def test_deleted_default_announcements_are_not_reseeded(client, db_session):
    from app.models.announcement import FeatureAnnouncement
    from app.services.announcement_service import AnnouncementService

    student = await _user(db_session, "ann-reader@test.com")
    headers = _auth(student)

    # Admin removed every announcement; reading the feed must not bring them back.
    resp = await client.get("/api/announcements/active", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["announcements"] == []

    # Startup seeding only runs on a brand new database, not one with accounts.
    await AnnouncementService.seed_defaults_if_empty(db_session)
    count = len((await db_session.scalars(select(FeatureAnnouncement))).all())
    assert count == 0


@pytest.mark.asyncio
async def test_startup_seeds_announcements_on_fresh_database(db_session):
    from app.models.announcement import FeatureAnnouncement
    from app.services.announcement_service import AnnouncementService, DEFAULT_INITIAL_ANNOUNCEMENTS

    await AnnouncementService.seed_defaults_if_empty(db_session)
    count = len((await db_session.scalars(select(FeatureAnnouncement))).all())
    assert count == len(DEFAULT_INITIAL_ANNOUNCEMENTS)


@pytest.mark.asyncio
async def test_tracking_requires_a_published_announcement(client, db_session):
    import uuid
    from app.models.announcement import FeatureAnnouncement

    student = await _user(db_session, "ann-tracker@test.com")
    headers = _auth(student)
    draft = FeatureAnnouncement(title="Draft", description="Not live yet", status="DRAFT")
    live = FeatureAnnouncement(title="Live", description="Out now", status="PUBLISHED")
    db_session.add_all([draft, live])
    await db_session.commit()
    draft_id, live_id = draft.id, live.id

    for ann_id in (uuid.uuid4(), draft_id):
        resp = await client.post(f"/api/announcements/{ann_id}/track", json={"status": "SEEN"}, headers=headers)
        assert resp.status_code == 404

    resp = await client.post(f"/api/announcements/{live_id}/track", json={"status": "SEEN"}, headers=headers)
    assert resp.status_code == 200


@pytest.mark.asyncio
async def test_two_tracking_calls_at_once_keep_the_later_status(db_session, monkeypatch):
    from sqlalchemy import select
    from sqlalchemy.exc import IntegrityError
    from app.models.announcement import FeatureAnnouncement, UserAnnouncementTracking
    from app.services.announcement_service import AnnouncementService

    student = await _user(db_session, "ann-race@test.com")
    live = FeatureAnnouncement(title="Live", description="Out now", status="PUBLISHED")
    db_session.add(live)
    await db_session.commit()
    user_id, live_id = student.id, live.id
    real_commit = db_session.commit
    calls = {"n": 0}

    async def racing_commit():
        calls["n"] += 1
        if calls["n"] == 1:
            # The other request ("SEEN") inserted its row first.
            await db_session.rollback()
            db_session.add(UserAnnouncementTracking(user_id=user_id, announcement_id=live_id, status="SEEN"))
            await real_commit()
            raise IntegrityError("INSERT", {}, Exception("uq_user_announcement"))
        return await real_commit()

    monkeypatch.setattr(db_session, "commit", racing_commit)
    row = await AnnouncementService.track_announcement(db_session, user_id, live_id, "DISMISSED")
    assert row.status == "DISMISSED"
    rows = (await db_session.execute(select(UserAnnouncementTracking))).scalars().all()
    assert [r.status for r in rows] == ["DISMISSED"]
