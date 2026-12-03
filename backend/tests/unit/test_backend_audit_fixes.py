"""Regression tests for the December 2026 backend audit fixes."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from starlette.requests import Request

from app.main import app
from app.core.config import settings
from app.core.database import Base, get_db
from app.core.rate_limiter import client_ip
from app.core.security import create_access_token, get_password_hash
from app.models.stored_archive import StoredArchive
from app.models.user import User, UserRole
from app.services.email_service import EmailService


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


async def _user(db, email, role=UserRole.STUDENT, password="StrongPass123!", full_name=None):
    user = User(
        email=email,
        hashed_password=get_password_hash(password),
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


def _project_payload(**overrides):
    payload = {
        "title": "Audit Test Project",
        "domain": "Web Development",
        "short_description": "A project used by the audit regression tests",
        "problem_statement": "Testing",
        "cover_image_url": "https://img.test/cover.png",
        "github_url": "https://github.com/example/audit",
        "status": "Draft",
    }
    payload.update(overrides)
    return payload


def _request(xff=None, peer="10.0.0.9"):
    headers = [(b"x-forwarded-for", xff.encode())] if xff else []
    return Request({"type": "http", "headers": headers, "client": (peer, 1234)})


def test_client_ip_ignores_client_forged_forwarding_entries(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)
    # Forged entry first, then what Vercel saw, then what Render saw.
    assert client_ip(_request("1.1.1.1, 203.0.113.7, 76.76.21.21")) == "203.0.113.7"
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 1)
    assert client_ip(_request("1.1.1.1, 203.0.113.7")) == "203.0.113.7"
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 0)
    assert client_ip(_request("1.1.1.1")) == "10.0.0.9"


@pytest.mark.asyncio
@pytest.mark.parametrize("field", ["github_url", "live_demo_url", "video_demo_url"])
async def test_project_rejects_javascript_links(client, db_session, field):
    owner = await _user(db_session, f"xss_{field}@school.edu")
    resp = await client.post(
        "/api/projects",
        json=_project_payload(**{field: "javascript:alert(document.cookie)"}),
        headers=_auth(owner),
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_project_cannot_reference_another_users_archive(client, db_session):
    victim = await _user(db_session, "victim@school.edu")
    attacker = await _user(db_session, "attacker@school.edu")
    db_session.add(StoredArchive(storage_key="victim-project/src_abc.zip", owner_id=victim.id, content=b"PK\x03\x04"))
    await db_session.commit()

    resp = await client.post(
        "/api/projects",
        json=_project_payload(zip_storage_key="victim-project/src_abc.zip"),
        headers=_auth(attacker),
    )
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_owner_cannot_write_reviewer_notes(client, db_session):
    owner = await _user(db_session, "notes_owner@school.edu")
    created = await client.post("/api/projects", json=_project_payload(), headers=_auth(owner))
    assert created.status_code == 201
    slug = created.json()["slug"]

    resp = await client.put(
        f"/api/projects/{slug}",
        json={"reviewer_notes": "Approved by the moderation team"},
        headers=_auth(owner),
    )
    assert resp.status_code == 200
    assert resp.json().get("reviewer_notes") in (None, "")


@pytest.mark.asyncio
async def test_template_endpoint_does_not_serve_project_archives(client, db_session):
    owner = await _user(db_session, "archive_owner@school.edu")
    db_session.add(StoredArchive(storage_key="some-project/private_src.zip", owner_id=owner.id, content=b"PK\x03\x04secret"))
    db_session.add(StoredArchive(storage_key="system/templates_catalog.json", owner_id=owner.id, content=b"[]"))
    await db_session.commit()

    for key in ("some-project/private_src.zip", "system/templates_catalog.json"):
        assert (await client.get(f"/api/resumes/templates/file/{key}")).status_code == 404
        assert (await client.get(f"/api/admin/templates/file/{key}")).status_code == 404


@pytest.mark.asyncio
async def test_login_timing_headers_hidden_in_production(client, db_session, monkeypatch):
    user = await _user(db_session, "timing@school.edu")
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    resp = await client.post("/api/auth/login", json={"email": user.email, "password": "StrongPass123!"})
    assert resp.status_code == 200
    assert "X-Login-Breakdown" not in resp.headers
    assert "Server-Timing" not in resp.headers


@pytest.mark.asyncio
async def test_login_is_limited_per_account(client, db_session):
    user = await _user(db_session, "bruteforce@school.edu")
    statuses = []
    for i in range(31):
        resp = await client.post(
            "/api/auth/login",
            json={"email": user.email, "password": f"wrong-{i}"},
            headers={"X-Forwarded-For": f"198.51.100.{i}, 203.0.113.{i}, 76.76.21.21"},
        )
        statuses.append(resp.status_code)
    assert 429 in statuses


@pytest.mark.asyncio
async def test_public_profile_lookup_is_safe(client, db_session):
    await _user(db_session, "sam@one.edu", full_name="Alex Rivera")
    await _user(db_session, "sam@two.edu", full_name="Blake Chen")
    # Wildcards and shared prefixes used to raise MultipleResultsFound (HTTP 500).
    assert (await client.get("/api/users/public/%25")).status_code == 404
    assert (await client.get("/api/users/public/sam")).status_code == 404
    # A full email address must not resolve a profile.
    assert (await client.get("/api/users/public/sam@one.edu")).status_code == 404


@pytest.mark.asyncio
async def test_moderation_email_escapes_user_text(monkeypatch):
    captured = {}

    async def fake_dispatch(cls, to_email, subject, html_body):
        captured["subject"] = subject
        captured["html"] = html_body
        return True

    monkeypatch.setattr(EmailService, "_dispatch_email", classmethod(fake_dispatch))
    await EmailService.send_project_moderation_email(
        to_email="student@school.edu",
        student_name="<b>Eve</b>",
        project_title="Evil\r\nBcc: x@y.z <script>alert(1)</script>",
        action="reject",
        reviewer_notes="<a href='https://phish.example'>click</a>",
    )
    assert "<script>" not in captured["html"]
    assert "<b>Eve</b>" not in captured["html"]
    assert "<a href='https://phish.example'>" not in captured["html"]
    assert "\n" not in captured["subject"] and "\r" not in captured["subject"]


def test_debug_defaults_off_in_production():
    from app.core.config import Settings

    prod = Settings(
        ENVIRONMENT="production",
        DATABASE_URL="postgresql://u:p@db.example.com:5432/app",
        JWT_SECRET="a" * 64,
        _env_file=None,
    )
    assert prod.DEBUG is False
