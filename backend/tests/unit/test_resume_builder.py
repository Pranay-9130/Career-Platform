import io
import uuid
import zipfile

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.main import app
from app.models.profile import Profile
from app.models.project import Project
from app.models.resume import Resume
from app.models.user import User, UserRole
from app.schemas.resume_builder import MAX_RESUMES_PER_USER
from app.services.resume_render import (
    blocks_to_text,
    build_blocks,
    normalize_section_order,
    pdf_safe_text,
    render_docx,
    render_pdf,
    resolve_template,
    safe_filename,
)
from app.services.skill_intelligence import extract_text_from_pdf

BASE = "/api/resume-builder/resumes"

owner = User(
    id=uuid.UUID("44444444-4444-4444-4444-444444444444"),
    email="asha@university.edu",
    hashed_password="hash",
    full_name="Asha Rao",
    role=UserRole.STUDENT,
    is_active=True,
    is_verified=True,
)
other = User(
    id=uuid.UUID("55555555-5555-5555-5555-555555555555"),
    email="ravi@university.edu",
    hashed_password="hash",
    full_name="Ravi Kumar",
    role=UserRole.STUDENT,
    is_active=True,
    is_verified=True,
)

# The frontend test (frontend/test/resumeDocument.test.mjs) checks the same
# sample against the same text, which keeps preview and exports in step.
SAMPLE = {
    "template_id": "classic",
    "personal_info": {
        "full_name": "Asha Rao",
        "headline": "Computer Science Student",
        "email": "asha@example.com",
        "phone": "+91 98765 43210",
        "location": "Hyderabad",
        "linkedin": "https://www.linkedin.com/in/asharao/",
        "github": "github.com/asharao",
        "portfolio": "",
    },
    "summary": "Final year student   building web apps.",
    "education": [{
        "institution": "JNTU Hyderabad",
        "degree": "B.Tech in Computer Science",
        "location": "Hyderabad",
        "start_date": "2022",
        "end_date": "2026",
        "gpa": "8.7",
        "highlights": "Data Structures, DBMS",
    }],
    "experience": [{
        "role": "Software Intern",
        "company": "Acme Labs",
        "location": "Remote",
        "start_date": "May 2025",
        "end_date": "",
        "current": True,
        "bullets": ["Built a REST API in FastAPI.", "  ", "Cut page load time by 30%."],
    }],
    "projects": [{
        "name": "Campus Connect",
        "tech_stack": "React, FastAPI",
        "link": "https://github.com/asharao/campus",
        "bullets": ["Shipped to 500 students."],
    }],
    "skills": ["Python", "React", "PostgreSQL", "Git"],
    "certifications": [{"name": "AWS Cloud Practitioner", "issuer": "Amazon Web Services", "date": "2025", "link": ""}],
    "section_order": ["summary", "experience", "education", "projects", "skills", "certifications"],
}

SAMPLE_TEXT = """Asha Rao
Computer Science Student
asha@example.com | +91 98765 43210 | Hyderabad | linkedin.com/in/asharao | github.com/asharao
SUMMARY
Final year student building web apps.
EXPERIENCE
Software Intern, Acme Labs
Remote | May 2025 - Present
- Built a REST API in FastAPI.
- Cut page load time by 30%.
EDUCATION
B.Tech in Computer Science, JNTU Hyderabad
Hyderabad | 2022 - 2026 | GPA: 8.7
Data Structures, DBMS
PROJECTS
Campus Connect
React, FastAPI | github.com/asharao/campus
- Shipped to 500 students.
SKILLS
Programming Languages: Python
Frontend: React
Databases: PostgreSQL
Tools: Git
CERTIFICATIONS
AWS Cloud Practitioner, Amazon Web Services
2025"""


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        session.add_all([owner, other])
        await session.commit()
        yield session
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_active_user] = lambda: owner
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


# ---------------------------------------------------------------------------
# Renderer
# ---------------------------------------------------------------------------

def test_blocks_match_shared_sample_text():
    assert blocks_to_text(build_blocks(SAMPLE)) == SAMPLE_TEXT


def test_empty_sections_are_left_out_and_order_is_completed():
    text = blocks_to_text(build_blocks({"personal_info": {"full_name": "A"}, "experience": [{"bullets": [""]}]}))
    assert text == "A"
    assert normalize_section_order(["skills", "bogus", "skills"]) == [
        "skills", "summary", "education", "experience", "internships", "projects",
        "certifications", "achievements",
    ]


def test_legacy_template_ids_and_skill_shapes_are_accepted():
    assert resolve_template("classic-tech") == "classic"
    assert resolve_template("modern-minimal") == "modern"
    assert resolve_template("compact-dense") == "technical"
    assert resolve_template("compact") == "technical"
    assert resolve_template("nope") == "classic"
    text = blocks_to_text(build_blocks({"skills": {"Languages": ["Python", "Go"]}}))
    assert "Python" in text and "Go" in text


@pytest.mark.parametrize("template_id", ["classic", "modern", "technical"])
def test_pdf_export_has_same_text_as_preview(template_id):
    pdf = render_pdf({**SAMPLE, "template_id": template_id})
    assert pdf.startswith(b"%PDF-")
    extracted = " ".join(extract_text_from_pdf(pdf).split())
    for line in SAMPLE_TEXT.splitlines():
        words = line[2:] if line.startswith("- ") else line
        assert " ".join(words.split()) in extracted, line


@pytest.mark.parametrize("template_id", ["classic", "modern", "technical"])
def test_docx_export_has_same_text_and_no_tables(template_id):
    import docx

    raw = render_docx({**SAMPLE, "template_id": template_id})
    assert zipfile.is_zipfile(io.BytesIO(raw))
    document = docx.Document(io.BytesIO(raw))
    assert document.tables == []
    paragraphs = [p.text for p in document.paragraphs if p.text]
    expected = [line[2:] if line.startswith("- ") else line for line in SAMPLE_TEXT.splitlines()]
    assert [p.upper() if p.isupper() else p for p in paragraphs] == expected


def test_internships_and_achievements_render_in_order():
    data = {
        "personal_info": {"full_name": "Asha Rao"},
        "internships": [{
            "role": "Backend Intern", "company": "Acme", "start_date": "May 2025",
            "current": True, "bullets": ["Built a queue worker", ""],
        }],
        "achievements": [{"title": "Smart India Hackathon finalist", "date": "2025", "details": "Top 5 of 300 teams"}],
        "section_order": ["achievements", "internships"],
    }
    text = blocks_to_text(build_blocks(data))
    assert text.splitlines() == [
        "Asha Rao",
        "ACHIEVEMENTS",
        "Smart India Hackathon finalist",
        "2025",
        "Top 5 of 300 teams",
        "INTERNSHIPS",
        "Backend Intern, Acme",
        "May 2025 - Present",
        "- Built a queue worker",
    ]
    for template_id in ("classic", "modern", "technical"):
        extracted = " ".join(extract_text_from_pdf(render_pdf({**data, "template_id": template_id})).split())
        assert "Smart India Hackathon finalist" in extracted
        assert "Backend Intern" in extracted


def test_pdf_leaves_out_characters_its_fonts_cannot_draw():
    pdf = render_pdf({
        "personal_info": {"full_name": "अनन्या Sharma", "headline": "Backend dev 🚀"},
        "summary": "Stipend ₹20,000. Café “quoted”. Done ✓",
    })
    text = extract_text_from_pdf(pdf)
    assert "■" not in text
    assert "Sharma" in text and "Backend dev" in text
    assert "Rs 20,000" in text
    assert "Café “quoted”" in text


def test_pdf_safe_text_keeps_western_text_and_drops_the_rest():
    assert pdf_safe_text("Café • R&D") == "Café • R&D"
    assert pdf_safe_text("₹500") == "Rs 500"
    assert pdf_safe_text("Hi 👋 there") == "Hi there"
    assert pdf_safe_text("अन Sharma") == "Sharma"


def test_download_name_keeps_whole_words_in_any_script():
    assert safe_filename("Asha Rao", "pdf") == "Asha_Rao_Resume.pdf"
    assert safe_filename("अनन्या Sharma", "pdf") == "अनन्या_Sharma_Resume.pdf"
    assert safe_filename("\U0001F680 José", "docx") == "José_Resume.docx"
    assert safe_filename("", "pdf") == "Resume_Resume.pdf"


def test_render_escapes_markup_in_user_text():
    pdf = render_pdf({"personal_info": {"full_name": "<b>Asha</b> & Co"}, "summary": "a < b"})
    assert "<b>Asha</b> & Co" in extract_text_from_pdf(pdf)


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_requires_authentication(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        assert (await c.get(BASE)).status_code == 401
        assert (await c.get("/api/resume-builder/import")).status_code == 401
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_create_prefills_name_and_first_resume_is_primary(client):
    first = await client.post(BASE, json={})
    assert first.status_code == 201
    body = first.json()
    assert body["title"] == "Untitled resume"
    assert body["template_id"] == "classic"
    assert body["personal_info"]["full_name"] == "Asha Rao"
    assert body["personal_info"]["email"] == "asha@university.edu"
    assert body["is_primary"] is True
    assert body["section_order"][0] == "summary"

    second = await client.post(BASE, json={"title": "Backend roles"})
    assert second.json()["is_primary"] is False


@pytest.mark.asyncio
async def test_full_lifecycle_rename_duplicate_delete(client):
    created = (await client.post(BASE, json={**SAMPLE, "title": "Main"})).json()
    rid = created["id"]
    assert created["experience"][0]["current"] is True

    renamed = await client.put(f"{BASE}/{rid}", json={"title": "  SDE internships  "})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "SDE internships"
    assert renamed.json()["summary"] == SAMPLE["summary"]

    dup = await client.post(f"{BASE}/{rid}/duplicate")
    assert dup.status_code == 201
    assert dup.json()["title"] == "SDE internships (copy)"
    assert dup.json()["skills"] == SAMPLE["skills"]
    assert dup.json()["is_primary"] is False

    listing = (await client.get(BASE)).json()
    assert listing["total"] == 2
    assert listing["limit"] == MAX_RESUMES_PER_USER

    assert (await client.delete(f"{BASE}/{rid}")).status_code == 204
    assert (await client.get(f"{BASE}/{rid}")).status_code == 404
    remaining = (await client.get(BASE)).json()["items"]
    assert len(remaining) == 1 and remaining[0]["is_primary"] is True


@pytest.mark.asyncio
async def test_other_users_cannot_read_change_copy_export_or_delete(client):
    rid = (await client.post(BASE, json={"title": "Private"})).json()["id"]
    act_as(other)
    assert (await client.get(f"{BASE}/{rid}")).status_code == 404
    assert (await client.put(f"{BASE}/{rid}", json={"title": "x"})).status_code == 404
    assert (await client.post(f"{BASE}/{rid}/duplicate")).status_code == 404
    assert (await client.get(f"{BASE}/{rid}/export")).status_code == 404
    assert (await client.delete(f"{BASE}/{rid}")).status_code == 404
    assert (await client.get(BASE)).json()["total"] == 0
    act_as(owner)
    assert (await client.get(f"{BASE}/{rid}")).json()["title"] == "Private"


@pytest.mark.asyncio
@pytest.mark.parametrize("payload", [
    {"title": ""},
    {"title": "x" * 121},
    {"template_id": "Bad Template!"},
    {"summary": "x" * 3001},
    {"personal_info": {"full_name": "x" * 121}},
    {"experience": [{"role": "r", "bullets": ["b"] * 13}]},
    {"experience": [{"role": "r", "bullets": ["x" * 501]}]},
    {"experience": [{"role": "r"}] * 21},
    {"skills": ["x" * 61]},
    {"skills": ["s"] * 101},
    {"section_order": ["summary", "photos"]},
])
async def test_validation_rejects_oversized_or_unknown_input(client, payload):
    rid = (await client.post(BASE, json={})).json()["id"]
    resp = await client.put(f"{BASE}/{rid}", json=payload)
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_unknown_fields_are_dropped_and_ats_score_survives_autosave(client, db_session):
    rid = (await client.post(BASE, json={})).json()["id"]
    resume = await db_session.get(Resume, uuid.UUID(rid))
    resume.personal_info = {**resume.personal_info, "latest_ats_score": 81}
    await db_session.commit()

    resp = await client.put(f"{BASE}/{rid}", json={
        "personal_info": {"full_name": "Asha R", "photo": "data:image/png;base64,AAAA"},
        "projects": [{"name": "P", "secret": "x", "bullets": ["a"]}],
        "skills": ["Python", "  ", ""],
    })
    body = resp.json()
    assert resp.status_code == 200
    assert "photo" not in body["personal_info"]
    assert "secret" not in body["projects"][0]
    assert body["skills"] == ["Python"]
    assert body["latest_ats_score"] == 81
    await db_session.refresh(resume)
    assert resume.personal_info["latest_ats_score"] == 81


@pytest.mark.asyncio
async def test_internships_and_achievements_are_saved_and_returned(client):
    rid = (await client.post(BASE, json={})).json()["id"]
    resp = await client.put(f"{BASE}/{rid}", json={
        "template_id": "technical",
        "internships": [{"role": "Data Intern", "company": "Acme", "bullets": ["Cleaned 2M rows"]}],
        "achievements": [{"title": "Dean's list", "date": "2024"}],
        "section_order": ["skills", "projects", "internships"],
    })
    assert resp.status_code == 200, resp.text
    body = (await client.get(f"{BASE}/{rid}")).json()
    assert body["template_id"] == "technical"
    assert body["internships"][0]["role"] == "Data Intern"
    assert body["internships"][0]["bullets"] == ["Cleaned 2M rows"]
    assert body["achievements"][0]["title"] == "Dean's list"
    assert body["section_order"][:3] == ["skills", "projects", "internships"]
    assert len(body["section_order"]) == 8
    dup = (await client.post(f"{BASE}/{rid}/duplicate")).json()
    assert dup["internships"][0]["company"] == "Acme"
    assert dup["achievements"][0]["date"] == "2024"


async def test_resume_count_is_capped(client, db_session):
    for i in range(MAX_RESUMES_PER_USER):
        db_session.add(Resume(user_id=owner.id, title=f"R{i}", template_id="classic", personal_info={},
                              education=[], experience=[], projects=[], skills=[], certifications=[]))
    await db_session.commit()
    resp = await client.post(BASE, json={})
    assert resp.status_code == 409
    some_id = (await client.get(BASE)).json()["items"][0]["id"]
    assert (await client.post(f"{BASE}/{some_id}/duplicate")).status_code == 409


@pytest.mark.asyncio
async def test_export_pdf_and_docx(client, db_session):
    rid = (await client.post(BASE, json={**SAMPLE, "template_id": "modern"})).json()["id"]

    pdf = await client.get(f"{BASE}/{rid}/export", params={"format": "pdf"})
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert 'filename="Asha_Rao_Resume.pdf"' in pdf.headers["content-disposition"]
    assert "Software Intern, Acme Labs" in extract_text_from_pdf(pdf.content)

    word = await client.get(f"{BASE}/{rid}/export", params={"format": "docx"})
    assert word.status_code == 200
    assert word.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert 'filename="Asha_Rao_Resume.docx"' in word.headers["content-disposition"]
    assert zipfile.is_zipfile(io.BytesIO(word.content))

    assert (await client.get(f"{BASE}/{rid}/export", params={"format": "exe"})).status_code == 422

    # Each export is counted per format for the admin settings page.
    from sqlalchemy import select
    from app.models.usage_event import UsageEvent

    events = (await db_session.execute(select(UsageEvent).where(UsageEvent.kind == "resume_export"))).scalars().all()
    assert sorted(e.subject for e in events) == ["modern/docx", "modern/pdf"]
    assert all(e.user_id is None for e in events)


@pytest.mark.asyncio
async def test_saved_resume_is_readable_by_ats_analyzer(client, monkeypatch):
    rid = (await client.post(BASE, json=SAMPLE)).json()["id"]
    captured = {}

    async def fake_health(text):
        captured["text"] = text
        return {"analysis_mode": "health_check", "overall_score": 74, "verdict": "Good", "summary": "ok"}

    import app.api.routes.resumes as resumes_routes
    monkeypatch.setattr(resumes_routes, "analyze_resume_health", fake_health)
    app.dependency_overrides[resumes_routes.ai_rate_limiter] = lambda: None
    resp = await client.post("/api/resumes/analyze-ats", json={"resume_id": rid, "analysis_mode": "health_check"})
    assert resp.status_code == 200, resp.text
    assert "Software Intern" in captured["text"]
    assert "Campus Connect" in captured["text"]
    assert (await client.get(f"{BASE}/{rid}")).json()["latest_ats_score"] == 74


@pytest.mark.asyncio
async def test_import_returns_profile_and_own_projects_only(client, db_session):
    db_session.add(Profile(
        user_id=owner.id, username="asha", headline="Aspiring backend engineer", bio="I like APIs.",
        university="JNTU Hyderabad", degree="B.Tech", graduation_year=2026,
        github_url="https://github.com/asharao", skills=["Python", "SQL"],
    ))
    db_session.add(Project(
        owner_id=owner.id, title="Campus Connect", slug="campus-connect", short_description="Student portal.",
        features=["Chat", "Events"], tech_stack=["React", "FastAPI"], github_url="https://github.com/asharao/cc",
        status="Published",
    ))
    db_session.add(Project(
        owner_id=other.id, title="Not mine", slug="not-mine", short_description="x", features=[],
        tech_stack=[], status="Published",
    ))
    await db_session.commit()

    data = (await client.get("/api/resume-builder/import")).json()
    assert data["personal_info"]["full_name"] == "Asha Rao"
    assert data["personal_info"]["headline"] == "Aspiring backend engineer"
    assert data["summary"] == "I like APIs."
    assert data["education"][0]["institution"] == "JNTU Hyderabad"
    assert data["education"][0]["end_date"] == "2026"
    assert data["skills"] == ["Python", "SQL"]
    assert [p["name"] for p in data["projects"]] == ["Campus Connect"]
    assert data["projects"][0]["tech_stack"] == "React, FastAPI"
    assert data["projects"][0]["bullets"] == ["Student portal.", "Chat", "Events"]


@pytest.mark.asyncio
@pytest.mark.parametrize("fmt", ["pdf", "docx"])
async def test_export_with_non_latin_name_downloads(client, fmt):
    payload = {**SAMPLE, "personal_info": {**SAMPLE["personal_info"], "full_name": "राहुल शर्मा"}}
    rid = (await client.post(BASE, json=payload)).json()["id"]
    resp = await client.get(f"{BASE}/{rid}/export", params={"format": fmt})
    assert resp.status_code == 200
    disposition = resp.headers["content-disposition"]
    disposition.encode("latin-1")
    assert f"filename*=UTF-8''" in disposition
    assert disposition.endswith(f"_Resume.{fmt}")
