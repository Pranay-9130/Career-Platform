"""Placement dashboard: drive copies, college and team details, and what needs attention on the overview."""
from datetime import datetime, timedelta, timezone

import pytest

from app.models.user import UserRole
from tests.unit.test_campus_drives import RULES, new_drive, setup  # noqa: F401 (fixture)
from tests.unit.test_institutions import (  # noqa: F401 (fixtures)
    act_as,
    client,
    db_session,
    make_college,
    make_user,
)
from tests.unit.test_placement_profile import make_faculty


@pytest.mark.asyncio
async def test_copy_makes_a_draft_with_the_same_rules_and_no_deadline(client, db_session, setup):
    act_as(setup["teacher"])
    deadline = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    source = await new_drive(client, deadline=deadline, location="Hyderabad")
    await client.post(f"/api/campus/drives/{source['id']}/publish")

    res = await client.post(f"/api/campus/drives/{source['id']}/copy")
    assert res.status_code == 201, res.text
    copy = res.json()
    assert copy["id"] != source["id"]
    assert copy["status"] == "draft" and copy["deadline"] is None
    assert copy["title"] == "Graduate engineer (copy)" and copy["location"] == "Hyderabad"
    assert copy["criteria"] == source["criteria"] and copy["criteria_version"] == 1


@pytest.mark.asyncio
async def test_staff_of_another_college_cannot_copy(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    other = await make_college(db_session, auto=True, domains=(("other.edu", "faculty"),))
    stranger = await make_faculty(db_session, other, email="t2@example.com")
    act_as(stranger)
    assert (await client.post(f"/api/campus/drives/{drive['id']}/copy")).status_code == 404
    act_as(setup["good"])
    assert (await client.post(f"/api/campus/drives/{drive['id']}/copy")).status_code == 403


@pytest.mark.asyncio
async def test_college_details_show_own_college_and_team_only(client, db_session, setup):
    await make_college(db_session, auto=True, domains=(("other.edu", "faculty"),))
    act_as(setup["teacher"])
    res = await client.get("/api/campus/college")
    assert res.status_code == 200, res.text
    colleges = res.json()
    assert [c["name"] for c in colleges] == ["Aurora University"]
    college = colleges[0]
    assert college["students"] == 3 and college["waiting_links"] == 0
    assert [m["is_you"] for m in college["team"]] == [True]
    assert college["domains"][0]["domain"] == "aurora.edu.in"

    act_as(setup["good"])
    assert (await client.get("/api/campus/college")).status_code == 403


@pytest.mark.asyncio
async def test_overview_lists_drives_closing_soon_and_flagged_interest(client, db_session, setup):
    act_as(setup["teacher"])
    soon = await new_drive(client, title="Closes soon", deadline=(datetime.now(timezone.utc) + timedelta(days=3)).isoformat())
    later = await new_drive(client, title="Closes later", deadline=(datetime.now(timezone.utc) + timedelta(days=40)).isoformat())
    for drive in (soon, later):
        await client.post(f"/api/campus/drives/{drive['id']}/publish")

    data = (await client.get("/api/campus/overview")).json()
    assert [d["title"] for d in data["upcoming"]] == ["Closes soon"]
    assert data["flagged_interest"] == 0 and data["waiting_links"] == 0

    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{soon['id']}/interest")
    act_as(setup["teacher"])
    tighter = {**RULES, "min_cgpa": 9.0}
    await client.put(f"/api/campus/drives/{soon['id']}", json={"title": "Closes soon", "company_name": "Acme", "criteria": tighter})
    assert (await client.get("/api/campus/overview")).json()["flagged_interest"] == 1


@pytest.mark.asyncio
async def test_admin_sees_every_college(client, db_session, setup):
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    await make_college(db_session, auto=True, domains=(("other.edu", "faculty"),))
    act_as(admin)
    assert len((await client.get("/api/campus/college")).json()) == 2
