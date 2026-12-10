"""Archived placement guides are hidden from students and from the admin list, and can be restored."""
import uuid

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import create_access_token, get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.placement_preparation import PreparationMaterial, PreparationRole
from app.models.user import User, UserRole

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
ADMIN_BASE = "/api/admin/placement-preparation"
PUBLIC_BASE = "/api/placement-preparation"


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


async def _user(db, email, role):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


def _auth(user):
    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role.value})
    return {"Authorization": f"Bearer {token}"}


async def _guides(db):
    role = PreparationRole(name="Data Analyst", slug=f"data-analyst-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(role)
    await db.commit()
    guides = []
    for title in ("SQL basics", "Excel drills"):
        material = PreparationMaterial(role_id=role.id, title=title, file_path="", file_name="guide.pdf",
                                       file_content=PDF, file_size_bytes=len(PDF), is_published=True)
        db.add(material)
        guides.append(material)
    await db.commit()
    return role, guides


def _count_for(roles, slug):
    return next(r["material_count"] for r in roles if r["slug"] == slug)


async def test_archived_guide_is_hidden_and_can_be_restored(client, db_session):
    admin = await _user(db_session, "admin@example.com", UserRole.ADMIN)
    student = await _user(db_session, "student@example.com", UserRole.STUDENT)
    role, (sql, excel) = await _guides(db_session)
    as_student, as_admin = _auth(student), _auth(admin)

    # The roles list is cached, so it has to be refreshed when a guide is archived.
    assert _count_for((await client.get(f"{PUBLIC_BASE}/roles")).json(), role.slug) == 2

    res = await client.post(f"{ADMIN_BASE}/materials/{sql.id}/archive", headers=as_admin)
    assert res.status_code == 200, res.text
    archived_at = res.json()["archived_at"]
    assert archived_at

    listed = (await client.get(f"{PUBLIC_BASE}/roles/{role.slug}/materials", headers=as_student)).json()
    assert [m["title"] for m in listed] == ["Excel drills"]
    assert _count_for((await client.get(f"{PUBLIC_BASE}/roles")).json(), role.slug) == 1
    assert (await client.get(f"{PUBLIC_BASE}/roles/{role.slug}")).json()["material_count"] == 1
    for action in ("preview", "download"):
        assert (await client.get(f"{PUBLIC_BASE}/materials/{sql.id}/{action}", headers=as_student)).status_code == 404
    # Admins can still open it to decide whether to restore it.
    assert (await client.get(f"{PUBLIC_BASE}/materials/{sql.id}/preview", headers=as_admin)).status_code == 200

    default_list = (await client.get(f"{ADMIN_BASE}/materials", headers=as_admin)).json()
    assert [m["title"] for m in default_list] == ["Excel drills"]
    with_archived = (await client.get(f"{ADMIN_BASE}/materials", params={"show_archived": "true"}, headers=as_admin)).json()
    assert {m["title"]: bool(m["archived_at"]) for m in with_archived} == {"SQL basics": True, "Excel drills": False}

    # Archiving twice keeps the first date.
    again = await client.post(f"{ADMIN_BASE}/materials/{sql.id}/archive", headers=as_admin)
    assert again.status_code == 200 and again.json()["archived_at"] == archived_at

    restored = await client.post(f"{ADMIN_BASE}/materials/{sql.id}/restore", headers=as_admin)
    assert restored.status_code == 200 and restored.json()["archived_at"] is None
    assert restored.json()["is_published"] is True
    listed = (await client.get(f"{PUBLIC_BASE}/roles/{role.slug}/materials", headers=as_student)).json()
    assert sorted(m["title"] for m in listed) == ["Excel drills", "SQL basics"]
    assert _count_for((await client.get(f"{PUBLIC_BASE}/roles")).json(), role.slug) == 2

    log = (await db_session.execute(select(AdminAuditLog).order_by(AdminAuditLog.created_at))).scalars().all()
    assert [entry.action for entry in log] == [
        "POST /api/admin/placement-preparation/materials/{material_id}/archive",
        "POST /api/admin/placement-preparation/materials/{material_id}/archive",
        "POST /api/admin/placement-preparation/materials/{material_id}/restore",
    ]


async def test_archive_needs_an_admin_and_a_real_guide(client, db_session):
    admin = await _user(db_session, "admin@example.com", UserRole.ADMIN)
    student = await _user(db_session, "student@example.com", UserRole.STUDENT)
    _, (sql, _excel) = await _guides(db_session)
    assert (await client.post(f"{ADMIN_BASE}/materials/{sql.id}/archive", headers=_auth(student))).status_code == 403
    for action in ("archive", "restore"):
        res = await client.post(f"{ADMIN_BASE}/materials/{uuid.uuid4()}/{action}", headers=_auth(admin))
        assert res.status_code == 404
