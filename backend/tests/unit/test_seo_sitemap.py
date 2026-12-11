import pytest
import pytest_asyncio
import uuid
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.config import settings
from app.models.user import User, UserRole
from app.models.project import Project
from app.models.job import Job

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with session_factory() as session:
        yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_sitemap_xml_returns_valid_xml_structure(client):
    """
    GET /sitemap.xml returns HTTP 200 with application/xml media type
    and standard sitemaps.org XML envelope.
    """
    response = await client.get("/sitemap.xml")
    assert response.status_code == 200
    assert "application/xml" in response.headers.get("content-type", "")
    content = response.text

    assert '<?xml version="1.0" encoding="UTF-8"?>' in content
    assert '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' in content
    assert "</urlset>" in content

    # Key static pages must always be present
    base_url = settings.FRONTEND_URL.rstrip("/")
    assert f"<loc>{base_url}</loc>" in content
    assert f"<loc>{base_url}/projects</loc>" in content
    assert f"<loc>{base_url}/jobs</loc>" in content
    assert f"<loc>{base_url}/templates</loc>" in content
    assert f"<loc>{base_url}/features/ats-analyzer</loc>" in content
    assert f"<loc>{base_url}/about</loc>" in content
    assert f"<loc>{base_url}/contact</loc>" in content


@pytest.mark.asyncio
async def test_sitemap_includes_published_projects_but_no_job_pages(client, db_session):
    """
    Sitemap includes published projects, excludes drafts, and leaves out job
    detail pages, which need a sign-in and would show crawlers the login page.
    """
    author = User(
        email="author@university.edu",
        hashed_password="hash",
        full_name="Project Author",
        role=UserRole.STUDENT,
        is_active=True,
        is_verified=True,
    )
    db_session.add(author)
    await db_session.flush()

    # 1. Published Project
    pub_project = Project(
        owner_id=author.id,
        title="Published AI Vision Project",
        slug="published-ai-vision-project",
        domain="AI / Machine Learning",
        short_description="An approved, public project showcase",
        status="Published",
    )
    # 2. Draft Project (should be excluded)
    draft_project = Project(
        owner_id=author.id,
        title="Secret Internal Draft",
        slug="secret-internal-draft",
        domain="Web Development",
        short_description="Work in progress draft",
        status="Draft",
    )
    # 3. Active Job
    active_job = Job(
        title="Senior Cloud Architect",
        company_name="Google Cloud",
        domain="Cloud",
        job_type="Full-time",
        work_mode="Remote",
        location="Remote, US",
        experience_level="Senior",
        description="Build scalable distributed cloud infrastructure.",
        apply_url="https://cloud.google.com/careers",
        is_active=True,
    )
    # 4. Inactive Job (should be excluded)
    inactive_job = Job(
        title="Archived Summer Intern",
        company_name="Legacy Corp",
        domain="Software",
        job_type="Internship",
        work_mode="On-site",
        location="Boston, MA",
        experience_level="Entry Level",
        description="Position closed.",
        apply_url="https://legacy.corp/jobs/intern",
        is_active=False,
    )

    db_session.add_all([pub_project, draft_project, active_job, inactive_job])
    await db_session.commit()
    await db_session.refresh(active_job)
    await db_session.refresh(inactive_job)

    response = await client.get("/sitemap.xml")
    assert response.status_code == 200
    xml_text = response.text

    base_url = settings.FRONTEND_URL.rstrip("/")
    assert f"<loc>{base_url}/projects/{pub_project.slug}</loc>" in xml_text
    assert f"/jobs/{active_job.id}" not in xml_text

    projects_xml = (await client.get("/sitemap-projects.xml")).text
    assert f"<loc>{base_url}/projects/{pub_project.slug}</loc>" in projects_xml
    assert "secret-internal-draft" not in projects_xml
    assert f"<loc>{base_url}/about</loc>" not in projects_xml

    # Draft project and inactive job MUST NOT be in sitemap
    assert "secret-internal-draft" not in xml_text
    assert str(inactive_job.id) not in xml_text


@pytest.mark.asyncio
async def test_robots_txt_endpoint(client):
    """
    GET /robots.txt returns search engine indexing guidance and canonical sitemap.
    """
    response = await client.get("/robots.txt")
    assert response.status_code == 200
    assert "text/plain" in response.headers.get("content-type", "")
    content = response.text

    assert "User-agent: *" in content
    assert "Allow: /" in content
    assert "Disallow: /admin" in content
    assert "Disallow: /dashboard" in content
    assert "Disallow: /resume-builder" in content
    assert "Disallow: /profile$" in content
    assert "/workspace" not in content
    base_url = settings.FRONTEND_URL.rstrip("/")
    assert f"Sitemap: {base_url}/sitemap.xml" in content


@pytest.mark.asyncio
async def test_sitemap_lists_only_pages_signed_out_visitors_can_open(client):
    """Login-only tools and paths with no page would show crawlers a redirect or a 404."""
    response = await client.get("/sitemap.xml")
    base_url = settings.FRONTEND_URL.rstrip("/")
    for private_or_missing in ("/ats-analyzer", "/resumes", "/dashboard", "/skill-intelligence"):
        assert f"<loc>{base_url}{private_or_missing}</loc>" not in response.text
    for public in ("/privacy", "/terms", "/download-app", "/features/placement-preparation"):
        assert f"<loc>{base_url}{public}</loc>" in response.text


def test_static_robots_file_matches_the_api_version():
    """The Vercel-served robots.txt and the API one must not drift apart."""
    from pathlib import Path
    from app.api.routes.seo import generate_robots_txt

    static = Path(__file__).resolve().parents[3] / "frontend" / "public" / "robots.txt"
    if not static.exists():
        pytest.skip("frontend folder not present")
    assert static.read_text(encoding="utf-8") == generate_robots_txt("https://aspirespath.com")


@pytest.mark.asyncio
async def test_projects_sitemap_is_valid_when_empty(client):
    response = await client.get("/sitemap-projects.xml")
    assert response.status_code == 200
    assert "application/xml" in response.headers.get("content-type", "")
    assert response.text.startswith('<?xml version="1.0" encoding="UTF-8"?>')
    assert response.text.rstrip().endswith("</urlset>")
