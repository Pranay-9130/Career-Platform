"""Admin settings: tool toggles, resume formats and upload limits."""
import io
import zipfile

import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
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


async def make_user(db, email, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test User",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


def default_body(**changes):
    body = {
        "survival_tools": {"attendance": True, "cgpa": True, "placement-eligibility": True, "salary": True, "marks": True},
        "resume_formats": ["classic", "modern", "technical"],
        "upload_limits": {"project_zip_mb": 50, "project_image_mb": 5},
    }
    body.update(changes)
    return body


async def test_defaults_then_admin_saves(client, db_session):
    data = (await client.get("/api/settings")).json()
    assert data["resume_formats"] == ["classic", "modern", "technical"]
    assert data["upload_limits"] == {"project_zip_mb": 50, "project_image_mb": 5}

    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    body = default_body(survival_tools={"salary": False}, resume_formats=["technical", "classic"])
    resp = await client.put("/api/admin/settings", json=body)
    assert resp.status_code == 200, resp.text
    saved = (await client.get("/api/settings")).json()
    assert saved["survival_tools"]["salary"] is False and saved["survival_tools"]["cgpa"] is True
    assert saved["resume_formats"] == ["classic", "technical"]


async def test_invalid_settings_are_rejected(client, db_session):
    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    assert (await client.put("/api/admin/settings", json=default_body(resume_formats=[]))).status_code == 422
    assert (await client.put("/api/admin/settings", json=default_body(resume_formats=["fancy"]))).status_code == 422
    assert (await client.put("/api/admin/settings", json=default_body(survival_tools={"chess": True}))).status_code == 422
    all_off = {t: False for t in ("attendance", "cgpa", "placement-eligibility", "salary", "marks")}
    assert (await client.put("/api/admin/settings", json=default_body(survival_tools=all_off))).status_code == 422
    too_big = default_body(upload_limits={"project_zip_mb": 500, "project_image_mb": 5})
    assert (await client.put("/api/admin/settings", json=too_big)).status_code == 422


async def test_students_cannot_change_settings(client, db_session):
    act_as(await make_user(db_session, "s@example.com"))
    assert (await client.put("/api/admin/settings", json=default_body())).status_code == 403


async def test_disabled_format_blocks_new_resumes_only(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    student = await make_user(db_session, "s@example.com")
    act_as(student)
    made = await client.post("/api/resume-builder/resumes", json={"title": "Mine", "template_id": "modern"})
    assert made.status_code == 201, made.text

    act_as(admin)
    await client.put("/api/admin/settings", json=default_body(resume_formats=["classic", "technical"]))
    act_as(student)
    blocked = await client.post("/api/resume-builder/resumes", json={"title": "New", "template_id": "modern"})
    assert blocked.status_code == 400 and "turned off" in blocked.json()["detail"]
    rid = made.json()["id"]
    assert (await client.put(f"/api/resume-builder/resumes/{rid}", json={"title": "Still editable"})).status_code == 200
    assert (await client.put(f"/api/resume-builder/resumes/{rid}", json={"template_id": "modern"})).status_code == 200
    assert (await client.put(f"/api/resume-builder/resumes/{rid}", json={"template_id": "classic"})).status_code == 200
    assert (await client.put(f"/api/resume-builder/resumes/{rid}", json={"template_id": "modern"})).status_code == 400


async def test_upload_limit_lowers_the_cap(client, db_session):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    await client.put("/api/admin/settings", json=default_body(upload_limits={"project_zip_mb": 1, "project_image_mb": 5}))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("main.py", "x" * (1024 * 1024 + 10))
    act_as(await make_user(db_session, "s@example.com"))
    resp = await client.post("/api/projects/upload-zip", files={"file": ("p.zip", buffer.getvalue(), "application/zip")})
    assert resp.status_code == 400 and "1 MB" in resp.json()["detail"]


async def test_format_names_and_descriptions_can_be_changed(client, db_session):
    details = (await client.get("/api/settings")).json()["resume_format_details"]
    assert details["classic"] == {
        "name": "Classic ATS",
        "description": "Single column, serif type, no graphics. Reads cleanly in any ATS.",
    }
    assert details["technical"]["name"] == "Technical"

    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    body = default_body(resume_format_details={
        "classic": {"name": "  Campus   Classic ", "description": " Plain and safe. "},
        "modern": {"name": "Modern", "description": "   "},
    })
    resp = await client.put("/api/admin/settings", json=body)
    assert resp.status_code == 200, resp.text
    saved = (await client.get("/api/settings")).json()["resume_format_details"]
    assert saved["classic"] == {"name": "Campus Classic", "description": "Plain and safe."}
    # A blank description and a format left out keep the built-in text.
    assert saved["modern"] == {"name": "Modern", "description": details["modern"]["description"]}
    assert saved["technical"] == details["technical"]
    assert list(saved) == ["classic", "modern", "technical"]


async def test_bad_format_details_are_rejected(client, db_session):
    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    bad = [
        {"fancy": {"name": "Fancy", "description": ""}},
        {"classic": {"name": " ", "description": ""}},
        {"classic": {"name": "x" * 41, "description": ""}},
        {"classic": {"name": "Classic", "description": "d" * 201}},
        {"classic": {"name": "Same", "description": ""}, "modern": {"name": "same", "description": ""}},
    ]
    for details in bad:
        resp = await client.put("/api/admin/settings", json=default_body(resume_format_details=details))
        assert resp.status_code == 422, details


async def test_format_usage_counts_resumes_and_exports(client, db_session):
    from app.models.resume import Resume
    from app.services.usage_events import record_usage

    student = await make_user(db_session, "student@example.com")
    # Older rows use template aliases; they count toward the format they open in.
    for template_id in ("classic", "classic-tech", "template-2", "modern", "technical"):
        db_session.add(Resume(user_id=student.id, title="Resume", template_id=template_id))
    for subject in ("modern/pdf", "modern/docx", "classic/pdf", "classic/pdf"):
        record_usage(db_session, "resume_export", None, subject)
    await db_session.commit()

    act_as(student)
    assert (await client.get("/api/admin/settings/resume-format-usage")).status_code == 403
    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    usage = (await client.get("/api/admin/settings/resume-format-usage")).json()
    assert usage == {
        "classic": {"resumes": 2, "pdf_exports": 2, "docx_exports": 0},
        "modern": {"resumes": 2, "pdf_exports": 1, "docx_exports": 1},
        "technical": {"resumes": 1, "pdf_exports": 0, "docx_exports": 0},
    }
