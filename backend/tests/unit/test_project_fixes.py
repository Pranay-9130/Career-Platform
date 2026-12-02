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
