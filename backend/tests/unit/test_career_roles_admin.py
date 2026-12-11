"""Admins manage the career roles students target in Skill Intelligence and Career Discovery."""
import copy

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.platform_settings import PlatformSettings
from app.models.skill_intelligence import StudentTargetRole
from app.models.user import User, UserRole
from app.services import career_roles
from app.services.admin_audit import ACTION_LABELS
from app.services.skill_intelligence import CURATED_ROLES, calculate_suggested_roles_for_skills, listed_roles

BASE = "/api/admin/career-roles"


@pytest.fixture(autouse=True)
def default_catalog():
    """Every test starts and ends with the built-in catalog, so no other test sees these changes."""
    career_roles.reset_to_defaults()
    yield
    career_roles.reset_to_defaults()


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


async def make_user(db, email, name, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name=name,
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user


async def target(db, user, title):
    db.add(StudentTargetRole(user_id=user.id, target_role=title, experience_level="Student / Entry Level",
                             preferences={}))
    await db.commit()


def skill(name, **overrides):
    data = {
        "name": name,
        "category": "Data & AI",
        "is_essential": True,
        "learning_stage": 1,
        "estimated_duration": "2 weeks",
        "why_it_matters": f"{name} comes up in most analyst interviews.",
        "learning_objectives": ["Learn the basics", "Use it on a real dataset"],
        "practice_exercise": f"Use {name} on a public dataset and write up what you found.",
        "prerequisites": [],
        "resources": [{"title": f"{name} guide", "url": "https://example.com/guide", "resource_type": "Guide"}],
    }
    data.update(overrides)
    return data


def role_body(revision, **overrides):
    body = {
        "revision": revision,
        "domain": "Data & Analytics",
        "description": "Turns product data into clear decisions for growth teams.",
        "skills": [skill("SQL"), skill("Product Metrics", is_essential=False, learning_stage=2, prerequisites=["SQL"])],
    }
    body.update(overrides)
    return body


def by_title(payload):
    return {r["title"]: r for r in payload["roles"]}


async def test_custom_role_reaches_students_and_gap_analysis(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    student = await make_user(db_session, "asha@example.com", "Asha Rao")
    act_as(admin)

    res = await client.post(BASE, json={"title": "  Product   Analyst ", **role_body(0)})
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["revision"] == 1
    created = by_title(body)["Product Analyst"]
    assert created["source"] == "custom" and created["students"] == 0 and created["hidden"] is False
    assert [s["name"] for s in created["skills"]] == ["SQL", "Product Metrics"]
    assert "Product Analyst" in CURATED_ROLES

    act_as(student)
    listed = (await client.get("/api/skill-intelligence/roles")).json()
    row = next(r for r in listed if r["title"] == "Product Analyst")
    assert row["domain"] == "Data & Analytics" and row["total_curated_skills"] == 2

    gap = await client.get("/api/skill-intelligence/gap-analysis", params={"target_role": "Product Analyst"})
    assert gap.status_code == 200, gap.text
    gap_body = gap.json()
    assert gap_body["target_role"] == "Product Analyst"
    assert gap_body["total_role_skills"] == 2
    assert {s["name"] for s in gap_body["missing_skills"]} == {"SQL", "Product Metrics"}


async def test_hidden_role_is_not_listed_or_suggested_but_still_resolves(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    student = await make_user(db_session, "ben@example.com", "Ben Das")
    java_skills = [s["name"] for s in career_roles.DEFAULT_ROLES["Java Developer"]["skills"]]
    act_as(admin)

    res = await client.post(f"{BASE}/Java Developer/visibility", json={"revision": 0, "hidden": True})
    assert res.status_code == 200, res.text
    assert by_title(res.json())["Java Developer"]["hidden"] is True

    act_as(student)
    titles = [r["title"] for r in (await client.get("/api/skill-intelligence/roles")).json()]
    assert "Java Developer" not in titles and "Python Developer" in titles
    suggested = [r["role_title"] for r in calculate_suggested_roles_for_skills(java_skills)]
    assert "Java Developer" not in suggested

    # A student who already targets the hidden role keeps their own roadmap, not the fallback role.
    gap = (await client.get("/api/skill-intelligence/gap-analysis", params={"target_role": "Java Developer"})).json()
    assert gap["target_role"] == "Java Developer"
    assert {s["name"] for s in gap["missing_skills"]} == set(java_skills)

    act_as(admin)
    shown = await client.post(f"{BASE}/Java Developer/visibility", json={"revision": 1, "hidden": False})
    assert shown.status_code == 200 and by_title(shown.json())["Java Developer"]["hidden"] is False
    act_as(student)
    titles = [r["title"] for r in (await client.get("/api/skill-intelligence/roles")).json()]
    assert "Java Developer" in titles


async def test_edit_and_reset_a_built_in_role(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    act_as(admin)
    default = copy.deepcopy(career_roles.DEFAULT_ROLES["Data Analyst"])

    res = await client.put(f"{BASE}/Data Analyst", json=role_body(0, description="Reads data for product teams."))
    assert res.status_code == 200, res.text
    edited = by_title(res.json())["Data Analyst"]
    assert edited["source"] == "built_in" and edited["edited"] is True
    assert CURATED_ROLES["Data Analyst"]["description"] == "Reads data for product teams."
    assert [s["name"] for s in CURATED_ROLES["Data Analyst"]["skills"]] == ["SQL", "Product Metrics"]

    res = await client.post(f"{BASE}/Data Analyst/reset", json={"revision": 1})
    assert res.status_code == 200, res.text
    assert by_title(res.json())["Data Analyst"]["edited"] is False
    assert CURATED_ROLES["Data Analyst"] == default

    # Saving a built-in role unchanged does not mark it edited.
    same = {"revision": 2, "domain": default["domain"], "description": default["description"],
            "skills": default["skills"]}
    res = await client.put(f"{BASE}/Data Analyst", json=same)
    assert res.status_code == 200, res.text
    assert by_title(res.json())["Data Analyst"]["edited"] is False
    assert res.json()["revision"] == 2  # nothing changed, so nothing was saved

    assert (await client.post(BASE, json={"title": "Product Analyst", **role_body(2)})).status_code == 201
    res = await client.post(f"{BASE}/Product Analyst/reset", json={"revision": 3})
    assert res.status_code == 400


@pytest.mark.parametrize("change", [
    {"skills": [skill("SQL", resources=[{"title": "Bad", "url": "javascript:alert(1)", "resource_type": "Guide"}])]},
    {"skills": [skill("SQL", resources=[{"title": "Bad", "url": "ftp://example.com/sql", "resource_type": "Guide"}])]},
    {"skills": [skill("SQL", resources=[{"title": "Long", "url": "https://example.com/" + "a" * 500,
                                         "resource_type": "Guide"}])]},
    {"skills": [skill("SQL", resources=[{"title": "Odd", "url": "https://example.com/x", "resource_type": "Podcast"}])]},
    {"skills": [skill("SQL", resources=[{"title": f"R{i}", "url": f"https://example.com/{i}",
                                         "resource_type": "Guide"} for i in range(7)])]},
    {"skills": [skill(f"Skill {i}") for i in range(31)]},
    {"skills": []},
    {"skills": [skill("SQL"), skill("sql")]},
    {"skills": [skill("SQL", prerequisites=["SQL"])]},
    {"skills": [skill("SQL", learning_stage=5)]},
    {"skills": [skill("SQL", learning_objectives=[f"Objective {i}" for i in range(9)])]},
    {"description": "x" * 301},
    {"title": "Other"},
    {"title": "UI/UX Designer"},
    {"title": "A"},
    {"title": "12345"},
])
async def test_create_rejects_invalid_roles(client, db_session, change):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    act_as(admin)
    body = {"title": "Product Analyst", **role_body(0)}
    body.update(change)
    res = await client.post(BASE, json=body)
    assert res.status_code == 422, res.text
    assert "Product Analyst" not in CURATED_ROLES


async def test_total_size_is_capped(client, db_session, monkeypatch):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    act_as(admin)
    monkeypatch.setattr(career_roles, "MAX_STORED_BYTES", 500)
    res = await client.post(BASE, json={"title": "Product Analyst", **role_body(0)})
    assert res.status_code == 422
    assert "too large" in res.json()["detail"]
    assert "Product Analyst" not in CURATED_ROLES


async def test_stale_revision_duplicates_and_delete_rules(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    student = await make_user(db_session, "cara@example.com", "Cara Lee")
    act_as(admin)
    assert (await client.post(BASE, json={"title": "Product Analyst", **role_body(0)})).status_code == 201

    stale = await client.put(f"{BASE}/Product Analyst", json=role_body(0, description="An older copy of the role."))
    assert stale.status_code == 409
    assert CURATED_ROLES["Product Analyst"]["description"] == "Turns product data into clear decisions for growth teams."

    duplicate = await client.post(BASE, json={"title": "product analyst", **role_body(1)})
    assert duplicate.status_code == 409
    clash = await client.post(BASE, json={"title": "DATA ANALYST", **role_body(1)})
    assert clash.status_code == 409

    assert (await client.put(f"{BASE}/Nobody Role", json=role_body(1))).status_code == 404
    built_in = await client.delete(f"{BASE}/Data Analyst", params={"revision": 1})
    assert built_in.status_code == 400

    await target(db_session, student, "Product Analyst")
    in_use = await client.delete(f"{BASE}/Product Analyst", params={"revision": 1})
    assert in_use.status_code == 409
    assert "1 student" in in_use.json()["detail"]

    row = (await db_session.execute(select(StudentTargetRole))).scalar_one()
    await db_session.delete(row)
    await db_session.commit()
    gone = await client.delete(f"{BASE}/Product Analyst", params={"revision": 1})
    assert gone.status_code == 200, gone.text
    assert "Product Analyst" not in by_title(gone.json())
    assert "Product Analyst" not in CURATED_ROLES


async def test_list_counts_students_and_writes_are_logged(client, db_session):
    admin = await make_user(db_session, "admin@example.com", "Admin", role=UserRole.ADMIN)
    for i, title in enumerate(["Data Analyst", "Data Analyst", "Blockchain Wizard"]):
        await target(db_session, await make_user(db_session, f"s{i}@example.com", f"Student {i}"), title)
    act_as(admin)

    res = await client.get(BASE)
    assert res.status_code == 200, res.text
    roles = by_title(res.json())
    assert list(roles)[:2] == ["Frontend Developer", "Backend Developer"]
    assert roles["Data Analyst"]["students"] == 2
    assert roles["Frontend Developer"]["students"] == 0
    assert "Blockchain Wizard" not in roles
    assert res.json()["revision"] == 0

    await client.post(BASE, json={"title": "Product Analyst", **role_body(0)})
    await client.put(f"{BASE}/Product Analyst", json=role_body(1, description="Reads product data for growth teams."))
    await client.post(f"{BASE}/Product Analyst/visibility", json={"revision": 2, "hidden": True})
    await client.post(f"{BASE}/Data Analyst/reset", json={"revision": 3})
    await client.delete(f"{BASE}/Product Analyst", params={"revision": 3})
    logged = (await db_session.execute(select(AdminAuditLog.action, AdminAuditLog.target_id))).all()
    assert [(a, t) for a, t in logged] == [
        ("POST /api/admin/career-roles", None),
        ("PUT /api/admin/career-roles/{title}", "Product Analyst"),
        ("POST /api/admin/career-roles/{title}/visibility", "Product Analyst"),
        ("POST /api/admin/career-roles/{title}/reset", "Data Analyst"),
        ("DELETE /api/admin/career-roles/{title}", "Product Analyst"),
    ]
    for action, _ in logged:
        assert ACTION_LABELS[action]


async def test_students_cannot_manage_roles(client, db_session):
    student = await make_user(db_session, "dev@example.com", "Dev Shah")
    act_as(student)
    assert (await client.get(BASE)).status_code == 403
    assert (await client.post(BASE, json={"title": "Product Analyst", **role_body(0)})).status_code == 403
    assert (await client.post(f"{BASE}/Java Developer/visibility",
                              json={"revision": 0, "hidden": True})).status_code == 403
    assert "Product Analyst" not in CURATED_ROLES


async def test_changes_saved_elsewhere_load_within_a_minute(client, db_session, monkeypatch):
    student = await make_user(db_session, "eve@example.com", "Eve Roy")
    clock = {"now": 1000.0}
    monkeypatch.setattr(career_roles, "_now", lambda: clock["now"])
    act_as(student)
    assert "Product Analyst" not in [r["title"] for r in (await client.get("/api/skill-intelligence/roles")).json()]

    # Another server process saves a new role and hides one.
    stored = {"revision": 7, "edited": {}, "hidden": ["Java Developer"],
              "custom": {"Product Analyst": {k: v for k, v in role_body(0).items() if k != "revision"}}}
    db_session.add(PlatformSettings(key=career_roles.SETTINGS_KEY, value=stored))
    await db_session.commit()

    clock["now"] += 30
    titles = [r["title"] for r in (await client.get("/api/skill-intelligence/roles")).json()]
    assert "Product Analyst" not in titles and "Java Developer" in titles

    clock["now"] += 31
    titles = [r["title"] for r in (await client.get("/api/skill-intelligence/roles")).json()]
    assert "Product Analyst" in titles and "Java Developer" not in titles


async def test_broken_stored_roles_are_skipped(db_session):
    stored = {"revision": 3, "hidden": ["Java Developer", "No Such Role"],
              "edited": {"Data Analyst": {"domain": "Data", "description": "Broken", "skills": []}},
              "custom": {"Product Analyst": {k: v for k, v in role_body(0).items() if k != "revision"},
                         "Bad Role": {"domain": "x"}}}
    db_session.add(PlatformSettings(key=career_roles.SETTINGS_KEY, value=stored))
    await db_session.commit()

    await career_roles.refresh_career_roles(db_session)
    assert CURATED_ROLES["Data Analyst"] == career_roles.DEFAULT_ROLES["Data Analyst"]
    assert "Product Analyst" in CURATED_ROLES and "Bad Role" not in CURATED_ROLES
    titles = [t for t, _ in listed_roles()]
    assert "Java Developer" not in titles and "Software Engineer" in titles
