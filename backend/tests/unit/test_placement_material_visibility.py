"""Unpublished placement materials are hidden from everyone except admins."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import create_access_token, get_password_hash
from app.models.placement_preparation import PreparationRole, PreparationMaterial
from app.models.user import User, UserRole

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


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
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name="Test User",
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


async def _material(db, published):
    role = PreparationRole(name="Python Developer", slug=f"python-{published}")
    db.add(role)
    await db.commit()
    material = PreparationMaterial(
        role_id=role.id,
        title="Guide",
        file_path="",
        file_name="guide.pdf",
        file_content=PDF,
        file_size_bytes=len(PDF),
        is_published=published,
    )
    db.add(material)
    await db.commit()
    await db.refresh(material)
    return material


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["preview", "download"])
async def test_unpublished_material_hidden_from_public_and_students(client, db_session, action):
    material = await _material(db_session, published=False)
    student = await _user(db_session, "student@example.com", UserRole.STUDENT)
    url = f"/api/placement-preparation/materials/{material.id}/{action}"

    assert (await client.get(url)).status_code == 404
    assert (await client.get(url, headers=_auth(student))).status_code == 404


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["preview", "download"])
async def test_unpublished_material_visible_to_admin(client, db_session, action):
    material = await _material(db_session, published=False)
    admin = await _user(db_session, "admin@example.com", UserRole.ADMIN)
    resp = await client.get(
        f"/api/placement-preparation/materials/{material.id}/{action}", headers=_auth(admin)
    )
    assert resp.status_code == 200
    assert resp.content == PDF


@pytest.mark.asyncio
async def test_published_material_stays_public(client, db_session):
    material = await _material(db_session, published=True)
    resp = await client.get(f"/api/placement-preparation/materials/{material.id}/preview")
    assert resp.status_code == 200
