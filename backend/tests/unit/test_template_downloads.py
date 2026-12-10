"""Admins see how often each resume template file was downloaded."""
import json

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.api.routes.admin import CATALOG_STORAGE_KEY
from app.api.routes.resumes import AVAILABLE_TEMPLATES
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.stored_archive import StoredArchive
from app.models.user import User, UserRole
from app.services.usage_events import record_usage

FILE = "/api/resumes/templates/file/"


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


@pytest.fixture
def keep_catalog():
    """The catalog is a module-level list; put it back for the other tests."""
    saved = [dict(t) for t in AVAILABLE_TEMPLATES]
    yield
    AVAILABLE_TEMPLATES[:] = saved


async def test_admin_sees_downloads_per_template(client, db_session, keep_catalog):
    admin = User(email="admin@example.com", hashed_password=get_password_hash("StrongPass123!"), full_name="Admin",
                 role=UserRole.ADMIN, is_active=True, is_verified=True)
    db_session.add(admin)
    await db_session.flush()
    catalog = [
        {"id": "one", "name": "One", "download_url": f"{FILE}templates/aa_one.pdf",
         "docx_download_url": f"{FILE}templates/aa_one.docx", "is_active": True},
        {"id": "two", "name": "Two", "download_url": f"{FILE}templates/bb_two.pdf", "is_active": True},
        {"id": "three", "name": "Three", "download_url": "", "is_active": False},
    ]
    db_session.add(StoredArchive(storage_key=CATALOG_STORAGE_KEY, owner_id=admin.id,
                                 content=json.dumps(catalog).encode("utf-8")))
    for key in ("templates/aa_one.pdf", "templates/aa_one.pdf", "templates/aa_one.docx", "templates/zz_gone.pdf"):
        record_usage(db_session, "template_download", None, key)
    await db_session.commit()
    app.dependency_overrides[get_current_active_user] = lambda: admin

    res = await client.get("/api/admin/templates")
    assert res.status_code == 200, res.text
    counts = {t["id"]: t["download_count"] for t in res.json()}
    assert counts == {"one": 3, "two": 0, "three": 0}
    # The shared catalog itself is not changed by the counts.
    assert all("download_count" not in t for t in AVAILABLE_TEMPLATES)
