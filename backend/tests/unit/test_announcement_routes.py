import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.main import app
from app.models.user import User, UserRole

admin = User(
    id=uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001"),
    email="admin@example.com",
    hashed_password="hash",
    full_name="Admin",
    role=UserRole.ADMIN,
    is_active=True,
    is_verified=True,
)
student = User(
    id=uuid.UUID("aaaaaaaa-0000-0000-0000-000000000002"),
    email="student@example.com",
    hashed_password="hash",
    full_name="Student",
    role=UserRole.STUDENT,
    is_active=True,
    is_verified=True,
)
other_student = User(
    id=uuid.UUID("aaaaaaaa-0000-0000-0000-000000000003"),
    email="other@example.com",
    hashed_password="hash",
    full_name="Other",
    role=UserRole.STUDENT,
    is_active=True,
    is_verified=True,
)


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        session.add_all([admin, student, other_student])
        await session.commit()
        yield session
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def create(client, **overrides):
    act_as(admin)
    body = {"title": "Resume builder", "description": "Build a resume in minutes", **overrides}
    resp = await client.post("/api/admin/announcements", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_students_cannot_manage_announcements(client):
    act_as(student)
    assert (await client.get("/api/admin/announcements")).status_code == 403
    resp = await client.post(
        "/api/admin/announcements", json={"title": "Nope", "description": "Not allowed here"}
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_drafts_stay_hidden_until_published(client):
    draft = await create(client, title="Mock interviews", status="DRAFT")
    assert draft["published_at"] is None

    act_as(student)
    active = (await client.get("/api/announcements/active")).json()
    assert active["announcements"] == []
    track = await client.post(f"/api/announcements/{draft['id']}/track", json={"status": "SEEN"})
    assert track.status_code == 404

    act_as(admin)
    published = await client.put(f"/api/admin/announcements/{draft['id']}", json={"status": "PUBLISHED"})
    assert published.json()["published_at"] is not None

    act_as(student)
    active = (await client.get("/api/announcements/active")).json()
    assert [a["title"] for a in active["announcements"]] == ["Mock interviews"]
    assert len(active["pending_popup_announcements"]) == 1


@pytest.mark.asyncio
async def test_tracking_updates_counts_per_student(client):
    ann = await create(client)

    act_as(student)
    resp = await client.post(f"/api/announcements/{ann['id']}/track", json={"status": "DEFERRED"})
    assert resp.status_code == 200
    resp = await client.post(f"/api/announcements/{ann['id']}/track", json={"status": "SEEN"})
    assert resp.json()["tracking"]["status"] == "SEEN"
    active = (await client.get("/api/announcements/active")).json()
    assert active["unread_count"] == 0
    assert active["pending_popup_announcements"] == []

    act_as(other_student)
    await client.post(f"/api/announcements/{ann['id']}/track", json={"status": "DISMISSED"})
    assert (await client.get("/api/announcements/active")).json()["unread_count"] == 1

    act_as(admin)
    [row] = (await client.get("/api/admin/announcements")).json()
    assert (row["seen_count"], row["dismissed_count"]) == (1, 1)


@pytest.mark.asyncio
async def test_bad_status_and_unknown_ids_are_rejected(client):
    ann = await create(client)
    act_as(student)
    bad = await client.post(f"/api/announcements/{ann['id']}/track", json={"status": "LIKED"})
    assert bad.status_code == 422
    missing = await client.post(f"/api/announcements/{uuid.uuid4()}/track", json={"status": "SEEN"})
    assert missing.status_code == 404

    act_as(admin)
    assert (await client.put(f"/api/admin/announcements/{uuid.uuid4()}", json={"title": "New"})).status_code == 404
    assert (await client.delete(f"/api/admin/announcements/{uuid.uuid4()}")).status_code == 404


@pytest.mark.asyncio
async def test_update_trims_text_and_delete_removes_it(client):
    ann = await create(client)
    resp = await client.put(
        f"/api/admin/announcements/{ann['id']}",
        json={"title": "  Resume builder 2  ", "link_label": "  Try it  "},
    )
    assert resp.json()["title"] == "Resume builder 2"
    assert resp.json()["link_label"] == "Try it"

    assert (await client.delete(f"/api/admin/announcements/{ann['id']}")).status_code == 200
    assert (await client.get("/api/admin/announcements")).json() == []
