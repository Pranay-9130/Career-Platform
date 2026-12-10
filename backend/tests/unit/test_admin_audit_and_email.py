"""Admin action log, bulk email to students, and the student opt-out."""
import pytest
import pytest_asyncio
from fastapi.routing import APIRoute
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.api.routes import admin as admin_routes
from app.api.routes import admin_placement_preparation, announcements
from app.api.routes import admin_tools
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog, AdminEmailCampaign, EmailOptOut
from app.models.profile import Profile
from app.models.project import Project
from app.models.user import User, UserRole
from app.services import admin_audit, bulk_email
from app.services.account_deletion import anonymize_user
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
async def client(db_session, monkeypatch):
    async def override_get_db():
        yield db_session

    scheduled = []
    monkeypatch.setattr(admin_tools, "schedule_campaign", lambda campaign_id: scheduled.append(campaign_id))
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        c.scheduled = scheduled
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def sent(monkeypatch):
    outbox = []

    async def fake_dispatch(to_email, subject, html_body, **kwargs):
        outbox.append({"to": to_email, "subject": subject, "html": html_body})
        return True

    monkeypatch.setattr(EmailService, "_dispatch_email", staticmethod(fake_dispatch))
    monkeypatch.setattr(bulk_email, "BATCH_PAUSE_SECONDS", 0)
    return outbox


async def make_user(db, email, role=UserRole.STUDENT, verified=True, active=True, grad_year=None):
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name=email.split("@")[0].title(),
        role=role,
        is_active=active,
        is_verified=verified,
    )
    db.add(user)
    await db.flush()
    db.add(Profile(user_id=user.id, username=email.split("@")[0].replace(".", ""), graduation_year=grad_year))
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


# ---------------------------------------------------------------- audit log

@pytest.mark.asyncio
async def test_admin_write_is_logged_and_failed_write_is_not(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    owner = await make_user(db_session, "owner@example.com")
    project = Project(owner_id=owner.id, title="Old demo", slug="old-demo", status="Rejected")
    db_session.add(project)
    await db_session.commit()
    project_id = str(project.id)
    act_as(admin)

    assert (await client.delete(f"/api/admin/projects/{project_id}")).status_code in (200, 204)
    assert (await client.delete("/api/admin/projects/00000000-0000-0000-0000-000000000000")).status_code == 404

    rows = (await db_session.execute(select(AdminAuditLog))).scalars().all()
    assert len(rows) == 1
    row = rows[0]
    assert row.admin_id == admin.id
    assert row.action == "DELETE /api/admin/projects/{identifier}"
    assert row.target_id == project_id
    assert row.admin_email == "admin@example.com"

    res = await client.get("/api/admin/audit-log")
    assert res.status_code == 200
    item = res.json()["items"][0]
    assert item["label"] == "Deleted a project"
    assert item["target_id"] == project_id


@pytest.mark.asyncio
async def test_audit_log_keeps_safe_body_fields_only(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    res = await client.post("/api/admin/announcements", json={
        "title": "New ATS history", "description": "See every check you run.", "status": "DRAFT",
    })
    assert res.status_code in (200, 201)
    row = (await db_session.execute(select(AdminAuditLog))).scalar_one()
    assert row.details["body"] == {"title": "New ATS history", "status": "DRAFT"}


@pytest.mark.asyncio
async def test_audit_log_filters_and_is_admin_only(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    student = await make_user(db_session, "student@example.com")
    for action in ("POST /api/admin/jobs", "DELETE /api/admin/jobs/{identifier}", "POST /api/admin/jobs"):
        db_session.add(AdminAuditLog(admin_id=admin.id, admin_email=admin.email, action=action, details={}))
    await db_session.commit()

    act_as(admin)
    res = await client.get("/api/admin/audit-log", params={"action": "POST /api/admin/jobs", "limit": 1})
    assert res.json()["total"] == 2
    assert len(res.json()["items"]) == 1
    actions = (await client.get("/api/admin/audit-log/actions")).json()
    assert {"action": "POST /api/admin/jobs", "label": "Posted a job"} in actions

    act_as(student)
    assert (await client.get("/api/admin/audit-log")).status_code == 403


def test_every_admin_write_route_is_audited():
    routers = [admin_routes.router, admin_placement_preparation.router, announcements.admin_router, admin_tools.router]
    missing = []
    for router in routers:
        for route in router.routes:
            if not isinstance(route, APIRoute) or not ({"POST", "PUT", "PATCH", "DELETE"} & route.methods):
                continue
            calls = {dep.call for dep in route.dependant.dependencies}
            if admin_audit.audit_admin_writes not in calls:
                missing.append(f"{sorted(route.methods)} {route.path}")
    assert missing == []


def test_every_admin_write_route_has_a_label():
    paths = app.openapi()["paths"]
    unlabelled = [
        f"{method.upper()} {path}"
        for path, ops in paths.items() if path.startswith("/api/admin")
        for method in ops if method in ("post", "put", "patch", "delete")
        if f"{method.upper()} {path}" not in admin_audit.ACTION_LABELS
        and f"{method.upper()} {path}" not in admin_audit.NOT_AUDITED
    ]
    assert unlabelled == []


# ---------------------------------------------------------------- bulk email

@pytest.mark.asyncio
async def test_preview_counts_only_reachable_students(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "a@example.com", grad_year=2026)
    await make_user(db_session, "b@example.com", grad_year=2027)
    await make_user(db_session, "unverified@example.com", verified=False, grad_year=2026)
    await make_user(db_session, "inactive@example.com", active=False)
    optout = await make_user(db_session, "optout@example.com", grad_year=2026)
    db_session.add(EmailOptOut(user_id=optout.id))
    await db_session.commit()
    act_as(admin)

    async def count(**audience):
        res = await client.post("/api/admin/emails/preview", json={"audience": audience})
        assert res.status_code == 200
        return res.json()["recipients"]

    assert await count() == 3
    assert await count(verified_only=True) == 2
    assert await count(verified_only=True, graduation_year=2026) == 1
    assert (await db_session.execute(select(AdminAuditLog))).scalars().all() == []


@pytest.mark.asyncio
async def test_campaign_is_queued_logged_and_sent(client, db_session, sent):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "a@example.com")
    await make_user(db_session, "b@example.com")
    act_as(admin)

    res = await client.post("/api/admin/emails", json={
        "subject": "Placement drive on Friday",
        "body": "Example Labs is hiring interns.\n\nApply by Thursday.",
        "audience": {},
    })
    assert res.status_code == 202
    campaign = res.json()
    assert campaign["status"] == "queued" and campaign["total"] == 2
    assert [str(c) for c in client.scheduled] == [campaign["id"]]

    import uuid
    await bulk_email.send_campaign(db_session, uuid.UUID(campaign["id"]))

    assert sorted(m["to"] for m in sent) == ["a@example.com", "b@example.com"]
    assert all(m["subject"] == "Placement drive on Friday" for m in sent)
    assert "Apply by Thursday." in sent[0]["html"]
    assert "/api/email/unsubscribe?token=" in sent[0]["html"]

    detail = (await client.get(f"/api/admin/emails/{campaign['id']}")).json()
    assert detail["status"] == "sent" and detail["sent"] == 2 and detail["failed"] == 0
    assert (await client.get("/api/admin/emails")).json()["items"][0]["id"] == campaign["id"]

    log = (await db_session.execute(select(AdminAuditLog))).scalar_one()
    assert log.action == "POST /api/admin/emails"
    assert log.details["body"]["subject"] == "Placement drive on Friday"


@pytest.mark.asyncio
async def test_campaign_validation_and_permissions(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    student = await make_user(db_session, "a@example.com")
    act_as(admin)
    assert (await client.post("/api/admin/emails", json={"subject": "", "body": "Hi"})).status_code == 422
    too_long = "x" * (bulk_email.MAX_BODY_CHARS + 1)
    assert (await client.post("/api/admin/emails", json={"subject": "Hi", "body": too_long})).status_code == 422
    act_as(student)
    assert (await client.post("/api/admin/emails", json={"subject": "Hi", "body": "Hi"})).status_code == 403
    assert (await client.post("/api/admin/emails/preview", json={})).status_code == 403


@pytest.mark.asyncio
async def test_campaign_with_no_recipients_is_rejected(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    res = await client.post("/api/admin/emails", json={"subject": "Hi", "body": "Hello", "audience": {}})
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_failed_sends_are_counted(db_session, monkeypatch):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "a@example.com")
    await make_user(db_session, "b@example.com")
    monkeypatch.setattr(bulk_email, "BATCH_PAUSE_SECONDS", 0)

    async def flaky(to_email, subject, html_body, **kwargs):
        return to_email.startswith("a@")

    monkeypatch.setattr(EmailService, "_dispatch_email", staticmethod(flaky))
    campaign = await bulk_email.create_campaign(db_session, admin, "Hi", "Hello", {})
    await db_session.commit()
    await bulk_email.send_campaign(db_session, campaign.id)
    await db_session.refresh(campaign)
    assert (campaign.sent, campaign.failed, campaign.status) == (1, 1, "sent")


# ---------------------------------------------------------------- opt-out

@pytest.mark.asyncio
async def test_student_can_opt_out_and_back_in(client, db_session):
    student = await make_user(db_session, "a@example.com")
    act_as(student)
    assert (await client.get("/api/users/me/email-preferences")).json() == {"announcements": True}
    res = await client.put("/api/users/me/email-preferences", json={"announcements": False})
    assert res.json() == {"announcements": False}
    assert len((await db_session.execute(select(EmailOptOut))).scalars().all()) == 1
    await client.put("/api/users/me/email-preferences", json={"announcements": False})
    assert len((await db_session.execute(select(EmailOptOut))).scalars().all()) == 1
    res = await client.put("/api/users/me/email-preferences", json={"announcements": True})
    assert res.json() == {"announcements": True}
    assert (await db_session.execute(select(EmailOptOut))).scalars().all() == []


@pytest.mark.asyncio
async def test_unsubscribe_link(client, db_session):
    student = await make_user(db_session, "a@example.com")
    token = bulk_email.unsubscribe_token(student.id)
    assert (await client.get("/api/email/unsubscribe", params={"token": token + "x"})).status_code == 400
    assert (await client.get("/api/email/unsubscribe", params={"token": "nonsense"})).status_code == 400
    res = await client.get("/api/email/unsubscribe", params={"token": token})
    assert res.status_code == 200
    assert "unsubscribed" in res.text.lower()
    again = await client.get("/api/email/unsubscribe", params={"token": token})
    assert again.status_code == 200
    rows = (await db_session.execute(select(EmailOptOut))).scalars().all()
    assert [r.user_id for r in rows] == [student.id]


@pytest.mark.asyncio
async def test_account_purge_removes_opt_out(db_session):
    student = await make_user(db_session, "a@example.com")
    db_session.add(EmailOptOut(user_id=student.id))
    await db_session.commit()
    await anonymize_user(db_session, student)
    await db_session.commit()
    assert (await db_session.execute(select(EmailOptOut))).scalars().all() == []


# ---------------------------------------------------------------- duplicate sends

@pytest.mark.asyncio
async def test_same_email_to_same_students_is_not_sent_twice(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "a@example.com", grad_year=2026)
    await make_user(db_session, "b@example.com", grad_year=2027)
    act_as(admin)
    email = {"subject": "Drive on Friday", "body": "Apply by Thursday.", "audience": {}}

    assert (await client.post("/api/admin/emails", json=email)).status_code == 202
    again = await client.post("/api/admin/emails", json={**email, "subject": " Drive on Friday "})
    assert again.status_code == 409
    assert "already" in again.json()["detail"]

    # Different text or a different audience is a new email.
    assert (await client.post("/api/admin/emails", json={**email, "body": "Apply by Wednesday."})).status_code == 202
    other_batch = {**email, "audience": {"graduation_year": 2027}}
    assert (await client.post("/api/admin/emails", json=other_batch)).status_code == 202

    rows = (await db_session.execute(select(AdminEmailCampaign))).scalars().all()
    assert len(rows) == 3
    assert len(client.scheduled) == 3


@pytest.mark.asyncio
async def test_resend_is_allowed_after_the_window_but_not_while_sending(client, db_session):
    import uuid
    from datetime import datetime, timedelta, timezone

    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    await make_user(db_session, "a@example.com")
    act_as(admin)
    email = {"subject": "Reminder", "body": "Fill the form.", "audience": {}}
    first = (await client.post("/api/admin/emails", json=email)).json()

    campaign = await db_session.get(AdminEmailCampaign, uuid.UUID(first["id"]))
    campaign.created_at = datetime.now(timezone.utc) - bulk_email.DUPLICATE_WINDOW - timedelta(minutes=1)
    campaign.status = "sending"
    await db_session.commit()
    # Still going out, so a copy would reach the same students twice.
    assert (await client.post("/api/admin/emails", json=email)).status_code == 409

    campaign.status = "sent"
    await db_session.commit()
    assert (await client.post("/api/admin/emails", json=email)).status_code == 202
