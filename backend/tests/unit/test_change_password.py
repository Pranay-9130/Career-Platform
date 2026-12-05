"""Changing the password while signed in."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.user import User, UserRole
from app.api.routes.auth import REFRESH_COOKIE_NAME

OLD = "OldStrongPass123!"
NEW = "NewStrongPass456!"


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


async def make_user(db, email):
    user = User(
        email=email,
        hashed_password=get_password_hash(OLD),
        full_name="Test User",
        role=UserRole.STUDENT,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    return user


async def login(client, email, password=OLD):
    resp = await client.post("/api/auth/login", json={"email": email, "password": password})
    return resp


def bearer(resp):
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def cookie(resp):
    return {"Cookie": f"{REFRESH_COOKIE_NAME}={resp.cookies[REFRESH_COOKIE_NAME]}"}


@pytest.mark.asyncio
async def test_change_password_signs_out_other_sessions_only(client, db_session):
    await make_user(db_session, "change@example.com")
    laptop = await login(client, "change@example.com")
    phone = await login(client, "change@example.com")
    client.cookies.clear()

    resp = await client.post(
        "/api/auth/change-password",
        json={"current_password": OLD, "new_password": NEW},
        headers=bearer(laptop),
    )
    assert resp.status_code == 200

    assert (await client.get("/api/auth/me", headers=bearer(laptop))).status_code == 200
    assert (await client.get("/api/auth/me", headers=bearer(phone))).status_code == 401
    assert (await client.post("/api/auth/refresh", headers=cookie(laptop))).status_code == 200
    client.cookies.clear()
    assert (await client.post("/api/auth/refresh", headers=cookie(phone))).status_code == 401

    assert (await login(client, "change@example.com", OLD)).status_code == 401
    assert (await login(client, "change@example.com", NEW)).status_code == 200


@pytest.mark.asyncio
async def test_wrong_current_password_is_rejected(client, db_session):
    await make_user(db_session, "wrong@example.com")
    session = await login(client, "wrong@example.com")

    resp = await client.post(
        "/api/auth/change-password",
        json={"current_password": "not-my-password", "new_password": NEW},
        headers=bearer(session),
    )
    assert resp.status_code == 400
    assert resp.json()["detail"] == "Current password is incorrect."
    assert (await login(client, "wrong@example.com", OLD)).status_code == 200


@pytest.mark.asyncio
async def test_repeated_wrong_guesses_are_throttled(client, db_session):
    await make_user(db_session, "guess@example.com")
    session = await login(client, "guess@example.com")

    codes = []
    for i in range(12):
        resp = await client.post(
            "/api/auth/change-password",
            json={"current_password": f"guess-{i}", "new_password": NEW},
            headers=bearer(session),
        )
        codes.append(resp.status_code)
    assert 429 in codes


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {"current_password": OLD, "new_password": OLD},
        {"current_password": OLD, "new_password": "short"},
        {"current_password": "", "new_password": NEW},
    ],
)
async def test_invalid_bodies_are_422(client, db_session, body):
    await make_user(db_session, "invalid@example.com")
    session = await login(client, "invalid@example.com")
    resp = await client.post("/api/auth/change-password", json=body, headers=bearer(session))
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_change_password_needs_sign_in(client):
    resp = await client.post(
        "/api/auth/change-password", json={"current_password": OLD, "new_password": NEW}
    )
    assert resp.status_code == 401
