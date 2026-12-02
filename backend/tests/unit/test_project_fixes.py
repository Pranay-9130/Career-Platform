"""Regression tests for project, application and job bugs found in the December sweep."""
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models.project import Project
from app.models.user import UserRole
from tests.unit.test_backend_audit_fixes import (  # reuse fixtures and helpers
    client,
    db_session,
    _auth,
    _project_payload,
    _user,
)


async def _published_project(client, db_session, owner, **overrides):
    created = await client.post("/api/projects", json=_project_payload(**overrides), headers=_auth(owner))
    assert created.status_code in (200, 201), created.text
    slug = created.json()["slug"]
    project = (await db_session.execute(select(Project).where(Project.slug == slug))).scalar_one()
    project.status = "Published"
    project.published_at = datetime.now(timezone.utc)
    await db_session.commit()
    return slug


@pytest.mark.asyncio
async def test_owner_edit_of_published_project_goes_back_to_review(client, db_session):
    owner = await _user(db_session, "owner_b4@school.edu")
    slug = await _published_project(client, db_session, owner)

    resp = await client.put(f"/api/projects/{slug}", json={"title": "Changed After Approval"}, headers=_auth(owner))
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "Submitted"

    db_session.expire_all()
    project = (await db_session.execute(select(Project).where(Project.slug == slug))).scalar_one()
    assert project.status == "Submitted" and project.published_at is None
    public = await client.get(f"/api/projects/{slug}")
    assert public.status_code in (403, 404)


@pytest.mark.asyncio
async def test_admin_edit_of_published_project_stays_published(client, db_session):
    owner = await _user(db_session, "owner_b4b@school.edu")
    admin = await _user(db_session, "admin_b4@school.edu", role=UserRole.ADMIN)
    slug = await _published_project(client, db_session, owner)

    resp = await client.put(f"/api/projects/{slug}", json={"title": "Admin Typo Fix"}, headers=_auth(admin))
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "Published"


async def _job(db_session):
    from app.models.job import Job

    job = Job(title="Backend Intern", company_name="Acme", location="Remote", work_mode="Remote",
              apply_url="https://jobs.example.com/1")
    db_session.add(job)
    await db_session.commit()
    await db_session.refresh(job)
    return job


@pytest.mark.asyncio
async def test_applying_twice_to_one_job_returns_the_same_application(client, db_session):
    student = await _user(db_session, "twice@school.edu")
    job = await _job(db_session)
    body = {"job_id": str(job.id), "company_name": "Acme", "position_title": "Backend Intern", "status": "Applied"}
    first = await client.post("/api/applications", json=body, headers=_auth(student))
    second = await client.post("/api/applications", json=body, headers=_auth(student))
    assert first.status_code == 201
    assert second.status_code in (200, 201)
    assert second.json()["id"] == first.json()["id"]
    listing = await client.get("/api/applications", headers=_auth(student))
    items = listing.json()["items"] if isinstance(listing.json(), dict) else listing.json()
    assert len([a for a in items if a.get("job_id") == str(job.id)]) == 1


@pytest.mark.asyncio
async def test_applying_to_a_missing_job_is_404_not_500(client, db_session):
    student = await _user(db_session, "ghostjob@school.edu")
    resp = await client.post(
        "/api/applications",
        json={"job_id": "00000000-0000-4000-8000-000000000000", "company_name": "X", "position_title": "Y", "status": "Applied"},
        headers=_auth(student),
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_null_for_required_application_field_is_422_not_500(client, db_session):
    student = await _user(db_session, "nullapp@school.edu")
    created = await client.post(
        "/api/applications",
        json={"company_name": "Acme", "position_title": "Intern", "status": "Applied"},
        headers=_auth(student),
    )
    app_id = created.json()["id"]
    resp = await client.put(f"/api/applications/{app_id}", json={"company_name": None}, headers=_auth(student))
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_null_title_and_long_domain_on_project_update_are_422(client, db_session):
    owner = await _user(db_session, "nullproj@school.edu")
    created = await client.post("/api/projects", json=_project_payload(), headers=_auth(owner))
    slug = created.json()["slug"]
    assert (await client.put(f"/api/projects/{slug}", json={"title": None}, headers=_auth(owner))).status_code == 422
    assert (await client.put(f"/api/projects/{slug}", json={"domain": "x" * 150}, headers=_auth(owner))).status_code == 422


@pytest.mark.asyncio
async def test_cannot_bookmark_someone_elses_draft(client, db_session):
    owner = await _user(db_session, "draftowner@school.edu")
    other = await _user(db_session, "snoop@school.edu")
    created = await client.post("/api/projects", json=_project_payload(), headers=_auth(owner))
    slug = created.json()["slug"]  # still a Draft
    resp = await client.post(f"/api/projects/{slug}/bookmark", headers=_auth(other))
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_owner_views_do_not_count_and_others_count_once(client, db_session):
    owner = await _user(db_session, "viewowner@school.edu")
    visitor = await _user(db_session, "visitor@school.edu")
    slug = await _published_project(client, db_session, owner)

    await client.get(f"/api/projects/{slug}", headers=_auth(owner))
    await client.get(f"/api/projects/{slug}", headers=_auth(visitor))
    db_session.expire_all()
    project = (await db_session.execute(select(Project).where(Project.slug == slug))).scalar_one()
    assert project.views_count == 1


@pytest.mark.parametrize("title", ["Facets", "Bookmarks", "My", "Images"])
def test_slugs_never_collide_with_fixed_project_routes(title):
    from app.api.routes.projects import _generate_slug

    assert _generate_slug(title) not in {"facets", "bookmarks", "my", "images"}


@pytest.mark.asyncio
async def test_project_titled_facets_is_reachable(client, db_session):
    owner = await _user(db_session, "facets@school.edu")
    slug = await _published_project(client, db_session, owner, title="Facets")
    resp = await client.get(f"/api/projects/{slug}")
    assert resp.status_code == 200 and resp.json()["title"] == "Facets"


@pytest.mark.parametrize("schema_name", ["JobCreate", "JobUpdate"])
def test_job_dates_with_and_without_timezone_are_compared_safely(schema_name):
    from pydantic import ValidationError
    from app.schemas import job as job_schemas

    schema = getattr(job_schemas, schema_name)
    base = {"title": "Intern", "company_name": "Acme"}
    ok = schema(**base, application_start_date="2026-12-01T00:00:00", deadline="2026-12-10T00:00:00+05:30")
    assert ok.deadline is not None
    with pytest.raises(ValidationError):
        schema(**base, application_start_date="2026-12-10T00:00:00", deadline="2026-12-01T00:00:00+05:30")
