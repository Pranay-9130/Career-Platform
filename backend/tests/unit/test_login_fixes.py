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


async def _google_login(client, monkeypatch, sub, email):
    from app.api.routes import auth
    from app.core.config import settings

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client")
    payload = {"sub": sub, "email": email, "email_verified": True, "name": "Owner"}
    monkeypatch.setattr(auth.google_id_token, "verify_oauth2_token", lambda c, r, a: payload)
    return await client.post("/api/auth/google", json={"credential": "test-google-credential-value"})


@pytest.mark.asyncio
async def test_google_link_to_unverified_account_drops_squatter_password(client, db_session, monkeypatch):
    await make_user(db_session, "victim@gmail.com", password="SquatterPass1!", verified=False)
    squatter = await client.post("/api/auth/login", json={"email": "victim@gmail.com", "password": "SquatterPass1!"})
    assert squatter.status_code == 200
    squatter_token = squatter.json()["access_token"]

    resp = await _google_login(client, monkeypatch, "google-victim", "victim@gmail.com")
    assert resp.status_code == 200

    again = await client.post("/api/auth/login", json={"email": "victim@gmail.com", "password": "SquatterPass1!"})
    assert again.status_code == 401
    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {squatter_token}"})
    assert me.status_code == 401


@pytest.mark.asyncio
async def test_google_link_to_verified_account_keeps_password(client, db_session, monkeypatch):
    await make_user(db_session, "owner@gmail.com", password="OwnerPass123!", verified=True)
    resp = await _google_login(client, monkeypatch, "google-owner", "owner@gmail.com")
    assert resp.status_code == 200
    login = await client.post("/api/auth/login", json={"email": "owner@gmail.com", "password": "OwnerPass123!"})
    assert login.status_code == 200


@pytest.mark.asyncio
async def test_login_and_register_reject_foreign_origin(client, db_session):
    await make_user(db_session, "origin@example.com", password="OriginPass123!")
    evil = {"Origin": "https://evil.example.net"}
    login = await client.post("/api/auth/login", json={"email": "origin@example.com", "password": "OriginPass123!"}, headers=evil)
    assert login.status_code == 403
    register = await client.post(
        "/api/auth/register",
        json={"email": "new@example.com", "password": "NewStrongPass1!", "full_name": "New"},
        headers=evil,
    )
    assert register.status_code == 403


@pytest.mark.asyncio
async def test_login_allows_site_origin_and_missing_origin(client, db_session):
    await make_user(db_session, "ok@example.com", password="OkPass12345!")
    for headers in ({}, {"Origin": "https://aspirepath.vercel.app"}):
        resp = await client.post("/api/auth/login", json={"email": "ok@example.com", "password": "OkPass12345!"}, headers=headers)
        assert resp.status_code == 200


def test_preview_origin_must_belong_to_our_vercel_team():
    from fastapi import HTTPException
    from starlette.requests import Request
    from app.api.routes.auth import validate_session_origin

    def check(origin):
        scope = {"type": "http", "headers": [(b"origin", origin.encode())]}
        validate_session_origin(Request(scope))

    check("https://aspirepath-git-bug-sweep-pranaykumarr800-8830s-projects.vercel.app")
    with pytest.raises(HTTPException):
        check("https://aspirepath-evil.vercel.app")


@pytest.mark.asyncio
async def test_refresh_cookie_is_lax_and_secure_in_production(client, db_session, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    await make_user(db_session, "cookie@example.com", password="CookiePass123!")
    resp = await client.post("/api/auth/login", json={"email": "cookie@example.com", "password": "CookiePass123!"})
    assert resp.status_code == 200
    cookie = resp.headers["set-cookie"].lower()
    assert "samesite=lax" in cookie and "secure" in cookie and "httponly" in cookie


def _refresh_cookie(resp):
    from app.api.routes.auth import REFRESH_COOKIE_NAME

    return {"Cookie": f"{REFRESH_COOKIE_NAME}={resp.cookies[REFRESH_COOKIE_NAME]}"}


@pytest.mark.asyncio
async def test_second_refresh_with_same_cookie_within_grace_succeeds(client, db_session):
    await make_user(db_session, "tabs@example.com", password="TabsPass12345!")
    login = await client.post("/api/auth/login", json={"email": "tabs@example.com", "password": "TabsPass12345!"})
    old = _refresh_cookie(login)

    first = await client.post("/api/auth/refresh", headers=old)
    second = await client.post("/api/auth/refresh", headers=old)  # another tab, same cookie
    assert first.status_code == 200 and second.status_code == 200
    assert second.json()["access_token"] == first.json()["access_token"]
    assert second.cookies.get("career_platform_refresh") == first.cookies.get("career_platform_refresh")

    me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {second.json()['access_token']}"})
    assert me.status_code == 200


@pytest.mark.asyncio
async def test_reused_refresh_cookie_after_grace_is_rejected(client, db_session):
    from app.api.routes import auth

    await make_user(db_session, "late@example.com", password="LatePass123456!")
    login = await client.post("/api/auth/login", json={"email": "late@example.com", "password": "LatePass123456!"})
    old = _refresh_cookie(login)
    assert (await client.post("/api/auth/refresh", headers=old)).status_code == 200

    for key, entry in list(auth._ROTATED.items()):  # age every grace entry past its window
        auth._ROTATED[key] = (0.0, *entry[1:])
    assert (await client.post("/api/auth/refresh", headers=old)).status_code == 401


@pytest.mark.asyncio
async def test_logout_ends_grace_for_the_old_cookie(client, db_session):
    await make_user(db_session, "out@example.com", password="OutPass1234567!")
    login = await client.post("/api/auth/login", json={"email": "out@example.com", "password": "OutPass1234567!"})
    old = _refresh_cookie(login)
    rotated = await client.post("/api/auth/refresh", headers=old)
    new_cookie = _refresh_cookie(rotated)

    assert (await client.post("/api/auth/logout", headers=new_cookie)).status_code == 204
    assert (await client.post("/api/auth/refresh", headers=old)).status_code == 401


def _from_ip(ip):
    return {"X-Forwarded-For": f"{ip}, 10.0.0.1"}


@pytest.mark.asyncio
async def test_successful_logins_never_lock_the_account(client, db_session):
    await make_user(db_session, "busy@example.com", password="BusyPass12345!")
    for i in range(12):
        resp = await client.post(
            "/api/auth/login",
            json={"email": "busy@example.com", "password": "BusyPass12345!"},
            headers=_from_ip(f"3.3.{i}.1"),
        )
        assert resp.status_code == 200


@pytest.mark.asyncio
async def test_one_attackers_failures_do_not_lock_out_the_owner_elsewhere(client, db_session):
    await make_user(db_session, "target@example.com", password="TargetPass1234!")
    attacker = _from_ip("1.1.1.1")
    codes = [
        (await client.post("/api/auth/login", json={"email": "target@example.com", "password": "wrong-password"}, headers=attacker)).status_code
        for _ in range(11)
    ]
    assert codes[:10] == [401] * 10 and codes[10] == 429  # attacker is throttled

    owner = await client.post(
        "/api/auth/login",
        json={"email": "target@example.com", "password": "TargetPass1234!"},
        headers=_from_ip("2.2.2.2"),
    )
    assert owner.status_code == 200


@pytest.mark.asyncio
async def test_many_ips_failing_one_account_still_trip_the_account_limit(client, db_session):
    await make_user(db_session, "spray@example.com", password="SprayPass12345!")
    for i in range(30):
        await client.post(
            "/api/auth/login",
            json={"email": "spray@example.com", "password": "wrong-password"},
            headers=_from_ip(f"4.4.{i}.1"),
        )
    blocked = await client.post(
        "/api/auth/login",
        json={"email": "spray@example.com", "password": "SprayPass12345!"},
        headers=_from_ip("5.5.5.5"),
    )
    assert blocked.status_code == 429


@pytest.mark.asyncio
async def test_login_attempts_do_not_use_up_the_register_bucket(client):
    same_ip = _from_ip("6.6.6.6")
    for _ in range(10):
        await client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}, headers=same_ip)
    resp = await client.post(
        "/api/auth/register",
        json={"email": "fresh@example.com", "password": "FreshPass12345!", "full_name": "Fresh"},
        headers=same_ip,
    )
    assert resp.status_code == 201


@pytest.mark.asyncio
async def test_register_blocks_every_configured_admin_email(client):
    from app.core.config import settings

    blocked = {settings.ADMIN_EMAIL, *settings.ADMIN_EMAILS}
    assert len(blocked) >= 2
    for email in blocked:
        resp = await client.post(
            "/api/auth/register",
            json={"email": email.upper(), "password": "AdminSquat12345!", "full_name": "Squatter"},
            headers=_from_ip("7.7.7.7"),
        )
        assert resp.status_code in (400, 403), email


async def _start_reset(client, db_session, email):
    from app.services.email_service import EmailService

    await make_user(db_session, email, password="OldPassword123!")
    assert (await client.post("/api/auth/forgot-password", json={"email": email})).status_code == 200
    return EmailService.get_last_dev_otp(email), EmailService.get_last_dev_reset_token(email)


@pytest.mark.asyncio
async def test_otp_reset_also_kills_the_emailed_link_token(client, db_session):
    email = "both@example.com"
    otp, link_token = await _start_reset(client, db_session, email)
    assert otp and link_token
    verified = await client.post("/api/auth/verify-reset-otp", json={"email": email, "otp": otp})
    assert verified.status_code == 200
    reset = await client.post("/api/auth/reset-password", json={
        "email": email, "reset_token": verified.json()["reset_token"], "new_password": "NewPassword123!",
    })
    assert reset.status_code == 200

    replay = await client.post("/api/auth/reset-password", json={
        "email": email, "token": link_token, "new_password": "AttackerPass123!",
    })
    assert replay.status_code == 400


@pytest.mark.asyncio
async def test_reset_token_claimed_once_even_if_read_twice(client, db_session, monkeypatch):
    """Simulate two requests that both passed the lookup: only the first may change the password."""
    from app.api.routes import auth

    email = "race@example.com"
    otp, _ = await _start_reset(client, db_session, email)
    token = (await client.post("/api/auth/verify-reset-otp", json={"email": email, "otp": otp})).json()["reset_token"]

    real = auth.run_in_threadpool
    calls = {"n": 0}

    async def hash_then_reuse(fn, *args, **kwargs):
        # While the first request hashes, a second request with the same token arrives.
        calls["n"] += 1
        if calls["n"] == 1:
            second = await client.post("/api/auth/reset-password", json={
                "email": email, "reset_token": token, "new_password": "SecondPassword1!",
            })
            calls["second"] = second.status_code
        return await real(fn, *args, **kwargs)

    monkeypatch.setattr(auth, "run_in_threadpool", hash_then_reuse)
    first = await client.post("/api/auth/reset-password", json={
        "email": email, "reset_token": token, "new_password": "FirstPassword12!",
    })
    monkeypatch.setattr(auth, "run_in_threadpool", real)
    assert sorted([first.status_code, calls["second"]]) == [200, 400]


@pytest.mark.asyncio
async def test_otp_attempts_counted_in_the_database(client, db_session):
    from sqlalchemy import select
    from app.models.password_reset import PasswordResetOTP

    email = "count@example.com"
    otp, _ = await _start_reset(client, db_session, email)
    wrong = "000000" if otp != "000000" else "111111"
    for _ in range(2):
        await client.post("/api/auth/verify-reset-otp", json={"email": email, "otp": wrong})
    db_session.expire_all()
    record = (await db_session.execute(select(PasswordResetOTP).where(PasswordResetOTP.email == email))).scalars().first()
    assert record.attempt_count == 2


def test_reset_token_expiry_handles_naive_datetimes():
    from datetime import datetime, timedelta
    from app.models.password_reset import PasswordResetToken

    past = PasswordResetToken(expires_at=datetime.utcnow() - timedelta(minutes=1))
    future = PasswordResetToken(expires_at=datetime.utcnow() + timedelta(minutes=10))
    assert past.is_expired is True
    assert future.is_expired is False


@pytest.mark.asyncio
async def test_unticked_keep_me_signed_in_gives_a_browser_session_cookie(client, db_session):
    await make_user(db_session, "shared@example.com", password="SharedPass1234!")
    resp = await client.post(
        "/api/auth/login",
        json={"email": "shared@example.com", "password": "SharedPass1234!", "remember_me": False},
    )
    assert resp.status_code == 200
    cookie = resp.headers["set-cookie"].lower()
    assert "max-age" not in cookie and "expires" not in cookie

    rotated = await client.post("/api/auth/refresh", headers=_refresh_cookie(resp))
    assert rotated.status_code == 200
    rotated_cookie = rotated.headers["set-cookie"].lower()
    assert "max-age" not in rotated_cookie and "expires" not in rotated_cookie


@pytest.mark.asyncio
async def test_keep_me_signed_in_default_keeps_persistent_cookie(client, db_session):
    await make_user(db_session, "home@example.com", password="HomePass123456!")
    resp = await client.post("/api/auth/login", json={"email": "home@example.com", "password": "HomePass123456!"})
    assert "max-age" in resp.headers["set-cookie"].lower()
    rotated = await client.post("/api/auth/refresh", headers=_refresh_cookie(resp))
    assert "max-age" in rotated.headers["set-cookie"].lower()
