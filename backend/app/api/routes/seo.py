from datetime import datetime, timezone
from xml.sax.saxutils import escape
from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.project import Project

router = APIRouter(tags=["SEO & Sitemaps"])


def _format_date(dt: datetime | None) -> str:
    if not dt:
        dt = datetime.now(timezone.utc)
    return dt.strftime("%Y-%m-%d")


async def generate_sitemap_xml(db: AsyncSession, base_url: str) -> str:
    """
    Builds an XML sitemap complying with the sitemaps.org protocol,
    dynamically incorporating all published projects.
    """
    # 1. Fetch published projects only
    stmt_projects = (
        select(Project.slug, Project.updated_at, Project.created_at)
        .where(Project.status == "Published")
        .order_by(Project.created_at.desc())
    )
    projects_res = await db.execute(stmt_projects)
    published_projects = projects_res.all()

    # Job detail pages need a sign-in, so crawlers would only see the login
    # page. They are left out of the sitemap on purpose.

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    # Public pages a signed-out visitor can open. Signed-in tools such as the
    # ATS analyzer redirect crawlers to the login page, so they are left out.
    static_routes = [
        {"path": "", "priority": "1.0", "changefreq": "daily"},
        {"path": "/projects", "priority": "0.9", "changefreq": "daily"},
        {"path": "/jobs", "priority": "0.9", "changefreq": "daily"},
        {"path": "/templates", "priority": "0.8", "changefreq": "weekly"},
        {"path": "/features/ats-analyzer", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/features/skill-intelligence", "priority": "0.7", "changefreq": "monthly"},
        {"path": "/features/placement-preparation", "priority": "0.7", "changefreq": "monthly"},
        {"path": "/features/college-survival-kit", "priority": "0.6", "changefreq": "monthly"},
        {"path": "/college-survival-kit", "priority": "0.6", "changefreq": "monthly"},
        {"path": "/college-survival-kit/attendance", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/college-survival-kit/cgpa", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/college-survival-kit/placement-eligibility", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/college-survival-kit/salary", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/college-survival-kit/marks", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/submission-guidelines", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/download-app", "priority": "0.5", "changefreq": "monthly"},
        {"path": "/about", "priority": "0.6", "changefreq": "monthly"},
        {"path": "/contact", "priority": "0.6", "changefreq": "monthly"},
        {"path": "/terms", "priority": "0.3", "changefreq": "yearly"},
        {"path": "/privacy", "priority": "0.3", "changefreq": "yearly"},
    ]

    urls_xml = []

    # Add static routes
    for item in static_routes:
        loc = f"{base_url}{item['path']}"
        urls_xml.append(
            f"  <url>\n"
            f"    <loc>{loc}</loc>\n"
            f"    <lastmod>{today_str}</lastmod>\n"
            f"    <changefreq>{item['changefreq']}</changefreq>\n"
            f"    <priority>{item['priority']}</priority>\n"
            f"  </url>"
        )

    # Add published projects
    for proj in published_projects:
        loc = f"{base_url}/projects/{escape(proj.slug)}"
        mod_date = _format_date(proj.updated_at or proj.created_at)
        urls_xml.append(
            f"  <url>\n"
            f"    <loc>{loc}</loc>\n"
            f"    <lastmod>{mod_date}</lastmod>\n"
            f"    <changefreq>weekly</changefreq>\n"
            f"    <priority>0.8</priority>\n"
            f"  </url>"
        )

    xml_content = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls_xml)
        + "\n</urlset>"
    )
    return xml_content


async def generate_projects_sitemap_xml(db: AsyncSession, base_url: str) -> str:
    """Sitemap of published project pages only. The static pages are listed in
    the frontend's own sitemap-pages.xml, built from src/seo/pages.js."""
    result = await db.execute(
        select(Project.slug, Project.updated_at, Project.created_at)
        .where(Project.status == "Published")
        .order_by(Project.created_at.desc())
    )
    urls = [
        f"  <url>\n"
        f"    <loc>{base_url}/projects/{escape(row.slug)}</loc>\n"
        f"    <lastmod>{_format_date(row.updated_at or row.created_at)}</lastmod>\n"
        f"  </url>"
        for row in result.all()
        if row.slug
    ]
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ("\n".join(urls) + "\n" if urls else "")
        + "</urlset>"
    )


# Signed-in pages. "/profile$" blocks only the settings page, not the public
# portfolios at /profile/<username>.
PRIVATE_PATHS = (
    "/admin",
    "/dashboard",
    "/career-discovery",
    "/my-projects",
    "/resume-builder",
    "/ats-analyzer",
    "/skill-intelligence",
    "/placement-preparation",
    "/applications",
    "/saved",
    "/profile$",
    "/settings",
    "/projects/submit",
    "/reset-password",
    "/marketplace",
    "/library",
    "/api/",
)


def generate_robots_txt(base_url: str) -> str:
    """
    Builds robots.txt that lets crawlers index public pages and keeps them out
    of the signed-in student workspace, the admin console and the API.
    """
    disallow = "".join(f"Disallow: {path}\n" for path in PRIVATE_PATHS)
    return f"User-agent: *\nAllow: /\n{disallow}\nSitemap: {base_url}/sitemap.xml\n"


@router.get("/sitemap.xml", response_class=Response)
async def sitemap_endpoint(db: AsyncSession = Depends(get_db)):
    """
    Generates and returns an XML sitemap of all public platform pages.
    """
    base_url = settings.FRONTEND_URL.rstrip("/")
    xml_data = await generate_sitemap_xml(db, base_url)
    return Response(content=xml_data, media_type="application/xml")


@router.get("/sitemap-projects.xml", response_class=Response)
async def projects_sitemap_endpoint(db: AsyncSession = Depends(get_db)):
    """Published project pages, served on the site through a Vercel rewrite."""
    base_url = settings.FRONTEND_URL.rstrip("/")
    xml_data = await generate_projects_sitemap_xml(db, base_url)
    return Response(
        content=xml_data,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/robots.txt", response_class=Response)
async def robots_endpoint():
    """
    Returns search crawler guidance with canonical sitemap reference.
    """
    base_url = settings.FRONTEND_URL.rstrip("/")
    content = generate_robots_txt(base_url)
    return Response(content=content, media_type="text/plain")
