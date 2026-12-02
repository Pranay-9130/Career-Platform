"""Regression tests for the December 2026 login and session fixes."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import get_password_hash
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


async def make_user(db, email, password="StrongPass123!", role=UserRole.STUDENT, verified=True, **extra):
    user = User(
        email=email,
        hashed_password=get_password_hash(password),
        full_name="Test User",
        role=role,
        is_active=True,
        is_verified=verified,
        **extra,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest.mark.asyncio
async def test_reset_password_without_token_is_422_not_500(client):
    resp = await client.post(
        "/api/auth/reset-password",
        json={"email": "someone@example.com", "new_password": "NewStrongPass1!"},
    )
    assert resp.status_code == 422
