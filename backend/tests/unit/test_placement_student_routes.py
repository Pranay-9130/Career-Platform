"""Student-facing placement preparation routes: roles, materials, preview, download."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.models.placement_preparation import PreparationRole, PreparationTopic, PreparationMaterial

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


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


async def _catalog(db):
    role = PreparationRole(name="Data Analyst", slug="data-analyst", display_order=1)
    hidden_role = PreparationRole(name="Retired Role", slug="retired-role", is_active=False)
    db.add_all([role, hidden_role])
    await db.commit()
    sql = PreparationTopic(role_id=role.id, name="SQL", slug="sql", display_order=1)
    stats = PreparationTopic(role_id=role.id, name="Statistics", slug="statistics", display_order=2)
    db.add_all([sql, stats])
    await db.commit()

    def material(title, topic, published=True, description=None):
        return PreparationMaterial(
            role_id=role.id,
            topic_id=topic.id if topic else None,
            title=title,
            description=description,
            file_path="",
            file_name=f"{title.lower().replace(' ', '-')}.pdf",
            file_content=PDF,
            file_size_bytes=len(PDF),
            is_published=published,
        )

    joins = material("Window Functions", sql, description="Ranking and running totals")
    basics = material("SQL Basics", sql)
    tests = material("Hypothesis Tests", stats)
    draft = material("Unreleased Draft", sql, published=False)
    db.add_all([joins, basics, tests, draft])
    await db.commit()
    return {"role": role, "sql": sql, "stats": stats, "joins": joins, "draft": draft}


@pytest.mark.asyncio
async def test_roles_list_counts_only_published_materials(client, db_session):
    data = await _catalog(db_session)
    resp = await client.get("/api/placement-preparation/roles")
    assert resp.status_code == 200
    roles = {r["slug"]: r for r in resp.json()}
    assert "retired-role" not in roles
    analyst = roles["data-analyst"]
    assert analyst["material_count"] == 3
    topics = {t["slug"]: t["material_count"] for t in analyst["topics"]}
    assert topics == {"sql": 2, "statistics": 1}
    assert data["role"].id is not None


@pytest.mark.asyncio
async def test_roles_list_seeds_defaults_when_empty(client):
    resp = await client.get("/api/placement-preparation/roles")
    assert resp.status_code == 200
    assert len(resp.json()) > 0


@pytest.mark.asyncio
async def test_role_lookup_is_case_insensitive_and_hides_inactive(client, db_session):
    await _catalog(db_session)
    found = await client.get("/api/placement-preparation/roles/Data-Analyst")
    assert found.status_code == 200
    assert found.json()["material_count"] == 3

    hidden = await client.get("/api/placement-preparation/roles/retired-role")
    assert hidden.status_code == 404
    missing = await client.get("/api/placement-preparation/roles/nope")
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_materials_filter_by_topic_and_search(client, db_session):
    data = await _catalog(db_session)
    base = "/api/placement-preparation/roles/data-analyst/materials"

    everything = await client.get(base)
    titles = {m["title"] for m in everything.json()}
    assert titles == {"Window Functions", "SQL Basics", "Hypothesis Tests"}

    by_topic = await client.get(base, params={"topic_id": str(data["stats"].id)})
    assert [m["title"] for m in by_topic.json()] == ["Hypothesis Tests"]

    by_description = await client.get(base, params={"search": "running totals"})
    assert [m["title"] for m in by_description.json()] == ["Window Functions"]
    assert by_description.json()[0]["topic_name"] == "SQL"

    missing_role = await client.get("/api/placement-preparation/roles/nope/materials")
    assert missing_role.status_code == 404


@pytest.mark.asyncio
async def test_preview_streams_inline_pdf(client, db_session):
    data = await _catalog(db_session)
    resp = await client.get(f"/api/placement-preparation/materials/{data['joins'].id}/preview")
    assert resp.status_code == 200
    assert resp.content == PDF
    assert resp.headers["content-type"] == "application/pdf"
    assert resp.headers["content-disposition"].startswith("inline;")


@pytest.mark.asyncio
async def test_download_sends_attachment_and_counts_it(client, db_session):
    data = await _catalog(db_session)
    url = f"/api/placement-preparation/materials/{data['joins'].id}/download"
    for _ in range(2):
        resp = await client.get(url)
        assert resp.status_code == 200
        assert resp.content == PDF
        assert resp.headers["content-disposition"].startswith("attachment;")

    await db_session.refresh(data["joins"])
    assert data["joins"].download_count == 2


@pytest.mark.asyncio
async def test_missing_material_returns_404(client, db_session):
    await _catalog(db_session)
    resp = await client.get(
        "/api/placement-preparation/materials/00000000-0000-0000-0000-000000000000/download"
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["preview", "download"])
async def test_non_ascii_file_names_do_not_break_the_response(client, db_session, action):
    data = await _catalog(db_session)
    data["joins"].file_name = "SQL गाइड – v2.pdf"
    await db_session.commit()

    resp = await client.get(f"/api/placement-preparation/materials/{data['joins'].id}/{action}")
    assert resp.status_code == 200
    disposition = resp.headers["content-disposition"]
    assert "filename*=UTF-8''SQL%20%E0%A4%97" in disposition
    disposition.encode("latin-1")


@pytest.mark.asyncio
async def test_download_count_is_incremented_in_sql(client, db_session):
    """A stale in-memory count must not overwrite downloads counted elsewhere."""
    from sqlalchemy import update

    data = await _catalog(db_session)
    material_id = data["joins"].id
    # Another worker already counted 5 downloads; this session still holds 0.
    await db_session.execute(
        update(PreparationMaterial)
        .where(PreparationMaterial.id == material_id)
        .values(download_count=5)
        .execution_options(synchronize_session=False)
    )
    await db_session.commit()

    resp = await client.get(f"/api/placement-preparation/materials/{material_id}/download")
    assert resp.status_code == 200

    count = (
        await db_session.execute(
            select(PreparationMaterial.download_count).where(PreparationMaterial.id == material_id)
        )
    ).scalar_one()
    assert count == 6
