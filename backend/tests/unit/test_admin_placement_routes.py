"""Admin management of placement preparation roles, topics and PDF materials."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.routes import admin_placement_preparation as admin_routes
from app.core.database import Base, get_db
from app.core.security import create_access_token, get_password_hash
from app.models.placement_preparation import PreparationRole, PreparationTopic, PreparationMaterial
from app.models.user import User, UserRole

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
BASE = "/api/admin/placement-preparation"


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
async def client(db_session, monkeypatch, tmp_path):
    async def override_get_db():
        yield db_session

    monkeypatch.setattr(admin_routes, "get_upload_dir", lambda: tmp_path)
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def _headers(db, role=UserRole.ADMIN, email="admin.qa@example.com"):
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name="Placement Admin",
        role=role,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role.value})
    return {"Authorization": f"Bearer {token}"}


async def _role(client, headers, **overrides):
    body = {"name": "Data Analyst", "description": "SQL and dashboards", **overrides}
    resp = await client.post(f"{BASE}/roles", json=body, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _upload(client, headers, role_id, topic_id=None, title="SQL Guide", published=True):
    data = {"role_id": role_id, "title": title, "is_published": str(published).lower()}
    if topic_id:
        data["topic_id"] = topic_id
    return await client.post(
        f"{BASE}/materials/upload",
        data=data,
        files={"file": ("sql-guide.pdf", PDF, "application/pdf")},
        headers=headers,
    )


@pytest.mark.asyncio
async def test_students_cannot_use_admin_routes(client, db_session):
    headers = await _headers(db_session, role=UserRole.STUDENT, email="student.qa@example.com")
    assert (await client.get(f"{BASE}/roles", headers=headers)).status_code == 403
    assert (await client.post(f"{BASE}/roles", json={"name": "X"}, headers=headers)).status_code == 403
    assert (await client.get(f"{BASE}/roles")).status_code == 401


@pytest.mark.asyncio
async def test_create_update_and_list_roles_including_inactive(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    assert role["slug"] == "data-analyst"

    duplicate = await client.post(f"{BASE}/roles", json={"name": "Data Analyst"}, headers=headers)
    assert duplicate.status_code == 400

    updated = await client.put(
        f"{BASE}/roles/{role['id']}",
        json={"name": "Data Analyst Intern", "slug": "Data Analyst Intern", "is_active": False},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["slug"] == "data-analyst-intern"
    assert updated.json()["is_active"] is False

    listed = await client.get(f"{BASE}/roles", headers=headers)
    assert "data-analyst-intern" in {r["slug"] for r in listed.json()}

    other = await _role(client, headers, name="Backend Developer")
    clash = await client.put(f"{BASE}/roles/{other['id']}", json={"slug": "data-analyst-intern"}, headers=headers)
    assert clash.status_code == 400


@pytest.mark.asyncio
async def test_topic_crud(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    created = await client.post(f"{BASE}/roles/{role['id']}/topics", json={"name": "Window Functions"}, headers=headers)
    assert created.status_code == 201
    topic = created.json()
    assert topic["slug"] == "window-functions"

    renamed = await client.put(f"{BASE}/topics/{topic['id']}", json={"name": "Windows", "slug": "Windows"}, headers=headers)
    assert renamed.json()["slug"] == "windows"

    deleted = await client.delete(f"{BASE}/topics/{topic['id']}", headers=headers)
    assert deleted.status_code == 200
    assert (await client.delete(f"{BASE}/topics/{topic['id']}", headers=headers)).status_code == 404


@pytest.mark.asyncio
async def test_upload_list_update_and_delete_material(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    topic = (await client.post(f"{BASE}/roles/{role['id']}/topics", json={"name": "SQL"}, headers=headers)).json()

    uploaded = await _upload(client, headers, role["id"], topic["id"], published=False)
    assert uploaded.status_code == 201, uploaded.text
    material = uploaded.json()
    assert material["file_name"] == "sql-guide.pdf"
    assert material["is_published"] is False

    drafts = await client.get(f"{BASE}/materials", params={"is_published": "false"}, headers=headers)
    assert [m["id"] for m in drafts.json()] == [material["id"]]
    by_search = await client.get(f"{BASE}/materials", params={"search": "sql guide"}, headers=headers)
    assert len(by_search.json()) == 1

    published = await client.put(
        f"{BASE}/materials/{material['id']}", json={"is_published": True, "title": " SQL Guide v2 "}, headers=headers
    )
    assert published.status_code == 200
    assert published.json()["title"] == "SQL Guide v2"
    assert published.json()["is_published"] is True

    removed = await client.delete(f"{BASE}/materials/{material['id']}", headers=headers)
    assert removed.status_code == 200
    assert (await db_session.execute(select(PreparationMaterial))).scalars().all() == []


@pytest.mark.asyncio
async def test_upload_rejects_non_pdf_and_unknown_role(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    not_pdf = await client.post(
        f"{BASE}/materials/upload",
        data={"role_id": role["id"], "title": "Fake"},
        files={"file": ("fake.pdf", b"MZ not a pdf", "application/pdf")},
        headers=headers,
    )
    assert not_pdf.status_code == 400

    unknown = await _upload(client, headers, "00000000-0000-0000-0000-000000000000")
    assert unknown.status_code == 404


@pytest.mark.asyncio
async def test_replace_swaps_the_pdf(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    material = (await _upload(client, headers, role["id"])).json()
    new_pdf = PDF.replace(b"1.4", b"1.7")
    replaced = await client.post(
        f"{BASE}/materials/{material['id']}/replace",
        files={"file": ("sql-guide-v2.pdf", new_pdf, "application/pdf")},
        headers=headers,
    )
    assert replaced.status_code == 200, replaced.text
    stored = (
        await db_session.execute(select(PreparationMaterial).where(PreparationMaterial.title == "SQL Guide"))
    ).scalar_one()
    await db_session.refresh(stored)
    assert stored.file_content == new_pdf


@pytest.mark.asyncio
async def test_deleting_a_role_removes_its_topics_and_materials(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    topic = (await client.post(f"{BASE}/roles/{role['id']}/topics", json={"name": "SQL"}, headers=headers)).json()
    await _upload(client, headers, role["id"], topic["id"])

    resp = await client.delete(f"{BASE}/roles/{role['id']}", headers=headers)
    assert resp.status_code == 200
    assert (await db_session.execute(select(PreparationRole))).scalars().all() == []
    assert (await db_session.execute(select(PreparationTopic))).scalars().all() == []
    assert (await db_session.execute(select(PreparationMaterial))).scalars().all() == []


@pytest.mark.asyncio
async def test_custom_slugs_are_normalized_so_students_can_open_the_role(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers, name="ML Engineer", slug="ML Engineer 2026")
    assert role["slug"] == "ml-engineer-2026"
    assert (await client.get("/api/placement-preparation/roles/ml-engineer-2026")).status_code == 200

    topic = await client.post(
        f"{BASE}/roles/{role['id']}/topics", json={"name": "Model Serving", "slug": "Model Serving"}, headers=headers
    )
    assert topic.json()["slug"] == "model-serving"


@pytest.mark.asyncio
async def test_names_without_letters_or_digits_are_rejected(client, db_session):
    headers = await _headers(db_session)
    resp = await client.post(f"{BASE}/roles", json={"name": "!!!"}, headers=headers)
    assert resp.status_code == 400
    blank = await client.post(f"{BASE}/roles", json={"name": "   "}, headers=headers)
    assert blank.status_code in (400, 422)


@pytest.mark.asyncio
async def test_material_topic_must_belong_to_its_role(client, db_session):
    headers = await _headers(db_session)
    analyst = await _role(client, headers)
    backend = await _role(client, headers, name="Backend Developer")
    analyst_topic = (
        await client.post(f"{BASE}/roles/{analyst['id']}/topics", json={"name": "SQL"}, headers=headers)
    ).json()

    wrong_role = await _upload(client, headers, backend["id"], analyst_topic["id"])
    assert wrong_role.status_code == 400

    material = (await _upload(client, headers, backend["id"])).json()
    moved = await client.put(
        f"{BASE}/materials/{material['id']}", json={"topic_id": analyst_topic["id"]}, headers=headers
    )
    assert moved.status_code == 400

    missing = await client.put(
        f"{BASE}/materials/{material['id']}",
        json={"topic_id": "00000000-0000-0000-0000-000000000000"},
        headers=headers,
    )
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_admin_changes_clear_the_student_roles_cache(client, db_session):
    """Students should see a new or hidden role at once, not after the 60 second cache."""
    from app.api.routes import placement_preparation as student_routes

    headers = await _headers(db_session)

    def prime_cache():
        student_routes._ROLES_CACHE["data"] = ["stale"]
        student_routes._ROLES_CACHE["expires_at"] = float("inf")

    prime_cache()
    role = await _role(client, headers)
    assert student_routes._ROLES_CACHE["data"] is None

    prime_cache()
    await client.put(f"{BASE}/roles/{role['id']}", json={"is_active": False}, headers=headers)
    assert student_routes._ROLES_CACHE["data"] is None

    prime_cache()
    await _upload(client, headers, role["id"])
    assert student_routes._ROLES_CACHE["data"] is None
    student_routes.invalidate_placement_roles_cache()


@pytest.mark.asyncio
async def test_material_difficulty_is_set_changed_and_cleared(client, db_session):
    headers = await _headers(db_session)
    role = await _role(client, headers)
    resp = await client.post(
        f"{BASE}/materials/upload",
        data={"role_id": role["id"], "title": "Joins", "difficulty": "Beginner"},
        files={"file": ("joins.pdf", PDF, "application/pdf")},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    material = resp.json()
    assert material["difficulty"] == "Beginner"

    bad = await client.post(
        f"{BASE}/materials/upload",
        data={"role_id": role["id"], "title": "X", "difficulty": "Expert"},
        files={"file": ("x.pdf", PDF, "application/pdf")},
        headers=headers,
    )
    assert bad.status_code == 422

    changed = await client.put(f"{BASE}/materials/{material['id']}", json={"difficulty": "Advanced"}, headers=headers)
    assert changed.json()["difficulty"] == "Advanced"
    cleared = await client.put(f"{BASE}/materials/{material['id']}", json={"difficulty": ""}, headers=headers)
    assert cleared.json()["difficulty"] is None


@pytest.mark.asyncio
async def test_reorder_roles_and_topics(client, db_session):
    headers = await _headers(db_session)
    first = await _role(client, headers, name="First Role")
    second = await _role(client, headers, name="Second Role")
    resp = await client.post(f"{BASE}/roles/reorder", json={"ids": [second["id"], first["id"]]}, headers=headers)
    assert resp.status_code == 200, resp.text
    roles = {r["id"]: r["display_order"] for r in (await client.get(f"{BASE}/roles", headers=headers)).json()}
    assert roles[second["id"]] == 0 and roles[first["id"]] == 1
    partial = await client.post(f"{BASE}/roles/reorder", json={"ids": [first["id"]]}, headers=headers)
    assert partial.status_code == 400

    a = (await client.post(f"{BASE}/roles/{first['id']}/topics", json={"name": "Alpha"}, headers=headers)).json()
    b = (await client.post(f"{BASE}/roles/{first['id']}/topics", json={"name": "Beta"}, headers=headers)).json()
    resp = await client.post(f"{BASE}/roles/{first['id']}/topics/reorder", json={"ids": [b["id"], a["id"]]}, headers=headers)
    assert resp.status_code == 200
    topics = (await db_session.execute(select(PreparationTopic).order_by(PreparationTopic.display_order))).scalars().all()
    assert [t.name for t in topics] == ["Beta", "Alpha"]


@pytest.mark.asyncio
async def test_usage_counts_downloads_in_the_period(client, db_session):
    from datetime import datetime, timedelta, timezone
    from app.models.usage_event import UsageEvent

    headers = await _headers(db_session)
    role = await _role(client, headers)
    popular = (await _upload(client, headers, role["id"], title="Popular")).json()
    quiet = (await _upload(client, headers, role["id"], title="Quiet")).json()
    for _ in range(2):
        assert (await client.get(f"/api/placement-preparation/materials/{popular['id']}/download")).status_code == 200
    db_session.add(UsageEvent(kind="prep_download", subject=quiet["id"],
                              created_at=datetime.now(timezone.utc) - timedelta(days=40)))
    await db_session.commit()

    usage = (await client.get(f"{BASE}/usage?window=30d", headers=headers)).json()
    assert usage[0]["title"] == "Popular" and usage[0]["downloads"] == 2 and usage[0]["download_count"] == 2
    assert next(u for u in usage if u["title"] == "Quiet")["downloads"] == 0
    everything = (await client.get(f"{BASE}/usage?window=all", headers=headers)).json()
    assert next(u for u in everything if u["title"] == "Quiet")["downloads"] == 1
