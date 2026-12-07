"""Admins edit the project decision emails; sending uses the saved text."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.project import Project
from app.models.user import User, UserRole
from app.services.email_service import EmailService
from app.services.email_templates import EmailTemplates, ModerationTemplate, fill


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


async def make_user(db, email, role, name="Asha"):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name=name,
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def test_fill_only_replaces_known_placeholders():
    assert fill("Hi {name}, {project} {other} {0}", "Asha", "Bot") == "Hi Asha, Bot {other} {0}"


def test_templates_validate():
    assert "{project}" in EmailTemplates().approve.subject
    with pytest.raises(ValueError):
        ModerationTemplate(subject="Line\nbreak", intro="ok")
    with pytest.raises(ValueError):
        ModerationTemplate(subject="", intro="ok")


async def test_custom_template_is_used_and_escaped(monkeypatch):
    captured = {}

    async def fake_dispatch(cls, to_email, subject, html_body):
        captured.update(subject=subject, html=html_body)
        return True

    monkeypatch.setattr(EmailService, "_dispatch_email", classmethod(fake_dispatch))
    template = ModerationTemplate(subject="Good news about {project}", intro="Well done {name}!")
    await EmailService.send_project_moderation_email(
        to_email="s@example.com", student_name="<b>Eve</b>", project_title="Bot\r\nBcc: x",
        action="approve", reviewer_notes="", template=template,
    )
    assert captured["subject"] == "Good news about Bot Bcc: x"
    assert "Well done &lt;b&gt;Eve&lt;/b&gt;!" in captured["html"]


async def test_admin_saves_templates_and_moderation_uses_them(client, db_session, monkeypatch):
    admin = await make_user(db_session, "tpl.admin@example.com", UserRole.ADMIN)
    owner = await make_user(db_session, "tpl.owner@example.com", UserRole.STUDENT)
    project = Project(owner_id=owner.id, title="Robot", slug="robot-tpl", short_description="r",
                      domain="Web Development", status="Submitted")
    db_session.add(project)
    await db_session.commit()

    app.dependency_overrides[get_current_active_user] = lambda: admin
    body = (await client.get("/api/admin/email-templates")).json()
    body["reject"]["subject"] = "About {project}"
    saved = await client.put("/api/admin/email-templates", json=body)
    assert saved.status_code == 200, saved.text

    sent = {}

    async def fake_send(**kwargs):
        sent.update(kwargs)
        return True

    monkeypatch.setattr(EmailService, "send_project_moderation_email", fake_send)
    res = await client.post(f"/api/admin/projects/{project.slug}/moderate",
                            json={"action": "reject", "reviewer_notes": "Add a README please."})
    assert res.status_code == 200, res.text
    assert sent["template"].subject == "About {project}"


async def test_students_cannot_edit_templates(client, db_session):
    student = await make_user(db_session, "tpl.student@example.com", UserRole.STUDENT)
    app.dependency_overrides[get_current_active_user] = lambda: student
    assert (await client.get("/api/admin/email-templates")).status_code == 403
