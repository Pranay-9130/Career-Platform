"""AspirePath 2.0 P4: one notice per event, drive and student; rescreen when details change; selected export."""
import pytest
from sqlalchemy import select

from app.models.admin_tools import AdminAuditLog
from app.models.campus_drive import CampusNotice, EligibilityResult, PlacementApplication
from app.models.institution import StudentMembership
from app.models.notification import Notification
from app.models.placement_profile import PlacementProfile
from app.models.user import UserRole
from tests.unit.test_campus_drives import RULES, new_drive, setup, student_with  # noqa: F401
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_placement_profile import link_student, make_faculty


async def titles(db, user):
    rows = (await db.execute(select(Notification).where(Notification.user_id == user.id))).scalars().all()
    return [n.title for n in rows]


async def published(client, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    return drive


@pytest.mark.asyncio
async def test_eligible_students_are_told_once(client, db_session, setup):
    drive = await published(client, setup)
    assert await titles(db_session, setup["good"]) == ["You are eligible for Graduate engineer at Acme"]
    assert await titles(db_session, setup["low"]) == []
    assert await titles(db_session, setup["unknown"]) == []
    await client.post(f"/api/campus/drives/{drive['id']}/screen")
    await client.post(f"/api/campus/drives/{drive['id']}/screen")
    assert len(await titles(db_session, setup["good"])) == 1


async def test_dashboard_announcements_and_rounds_are_scoped(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client, rounds=[{"name": "Technical interview", "kind": "technical", "start_at": "2030-01-01T10:00:00Z", "private_notes": "faculty only"}])
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    db_session.add(Notification(user_id=setup["low"].id, title="Private college update", message="Secret", link_url="/campus-placements"))
    db_session.add(Notification(user_id=setup["good"].id, title="Unrelated update", message="Other", link_url="/jobs"))
    await db_session.commit()
    act_as(setup["good"])
    response = await client.get("/api/campus/my/drives?dashboard=true")
    assert response.status_code == 200
    data = response.json()
    assert data["link_state"] == "approved" and data["drives"][0]["rounds"] == []
    assert [notice["title"] for notice in data["announcements"]] == ["You are eligible for Graduate engineer at Acme"]
    assert (await client.post(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 200
    app = (await db_session.execute(select(PlacementApplication).where(PlacementApplication.user_id == setup["good"].id))).scalar_one()
    app.status = "shortlisted"
    await db_session.commit()
    act_as(setup["good"])
    data = (await client.get("/api/campus/my/drives?dashboard=true")).json()
    assert data["drives"][0]["rounds"] == [{"name": "Technical interview", "kind": "technical", "start_at": "2030-01-01T10:00:00Z"}]


@pytest.mark.asyncio
async def test_draft_sends_nothing(client, db_session, setup):
    act_as(setup["teacher"])
    await new_drive(client)
    assert (await db_session.execute(select(CampusNotice))).scalars().all() == []


@pytest.mark.asyncio
async def test_shortlist_and_outcome_notices(client, db_session, setup):
    drive = await published(client, setup)
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    act_as(setup["teacher"])
    ids = [str(setup["good"].id)]
    await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": ids})
    await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": ids})
    await client.put(f"/api/campus/drives/{drive['id']}/outcome", json={"user_id": ids[0], "outcome": "selected"})
    await client.put(f"/api/campus/drives/{drive['id']}/outcome", json={"user_id": ids[0], "outcome": "selected"})
    got = await titles(db_session, setup["good"])
    assert got.count("You are shortlisted for Graduate engineer at Acme") == 1
    assert got.count("You are selected: Graduate engineer at Acme") == 1


@pytest.mark.asyncio
async def test_saving_the_wizard_rescreens_open_drives(client, db_session, setup):
    drive = await published(client, setup)
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == setup["unknown"].id))).scalar_one()
    profile.verification = {k: v for k, v in profile.verification.items() if k != "active_backlogs"}
    await db_session.commit()
    act_as(setup["unknown"])  # backlogs unknown: needs review, no notice yet
    assert await titles(db_session, setup["unknown"]) == []
    res = await client.put("/api/placement-profile/me/steps/4", json={"values": {"active_backlogs": 0}})
    assert res.status_code == 200, res.text
    row = (await db_session.execute(select(EligibilityResult).where(
        EligibilityResult.user_id == setup["unknown"].id, EligibilityResult.drive_id == __import__("uuid").UUID(drive["id"])))).scalar_one()
    # Self reported 0 is not verified yet, so the student still needs review, not eligible.
    assert row.result == "needs_review" and row.reasons == ["Active backlogs not verified yet"]
    act_as(setup["teacher"])
    res = await client.post(f"/api/campus/students/{setup['unknown'].id}/verify", json={"fields": ["active_backlogs"]})
    assert res.status_code == 200, res.text
    await db_session.refresh(row)
    assert row.result == "eligible"
    assert "You are eligible for Graduate engineer at Acme" in await titles(db_session, setup["unknown"])


@pytest.mark.asyncio
async def test_interest_that_stops_matching_is_flagged_and_told(client, db_session, setup):
    drive = await published(client, setup)
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    act_as(setup["teacher"])
    await client.put(f"/api/campus/drives/{drive['id']}", json={
        "title": "Graduate engineer", "company_name": "Acme", "criteria": {**RULES, "min_cgpa": 9},
    })
    app = (await db_session.execute(select(PlacementApplication))).scalar_one()
    await db_session.refresh(app)
    assert app.needs_review is True
    assert "Check your details for Graduate engineer" in await titles(db_session, setup["good"])


@pytest.mark.asyncio
async def test_approving_a_link_rescreens_the_student(client, db_session, setup):
    drive = await published(client, setup)
    late = await make_user(db_session, "late@example.com")
    from datetime import datetime, timezone
    db_session.add(StudentMembership(user_id=late.id, institution_id=setup["college"].id, institutional_email="21au009@aurora.edu.in",
                                     roll_number="21AU009", consent_at=datetime.now(timezone.utc), status="pending_approval",
                                     otp_attempts=0))
    db_session.add(PlacementProfile(user_id=late.id, preferences={}, wizard_step=8, graduation_year=2027, branch="IT",
                                    cgpa=9.0, cgpa_scale="10", active_backlogs=0,
                                    verification={f: "verified" for f in ("graduation_year", "branch", "cgpa", "active_backlogs")}))
    await db_session.commit()
    membership = (await db_session.execute(select(StudentMembership).where(StudentMembership.user_id == late.id))).scalar_one()
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    res = await client.post(f"/api/admin/institutions/students/{membership.id}/decision", json={"action": "approve"})
    assert res.status_code == 200, res.text
    assert "You are eligible for Graduate engineer at Acme" in await titles(db_session, late)


@pytest.mark.asyncio
async def test_export_only_selected_students(client, db_session, setup):
    drive = await published(client, setup)
    res = await client.get(f"/api/campus/drives/{drive['id']}/export?list=all&user_id={setup['low'].id}")
    lines = res.content.decode("utf-8-sig").splitlines()
    assert len(lines) == 2 and "21AU002" in lines[1]
    log = (await db_session.execute(select(AdminAuditLog))).scalars().one()
    assert log.details == {"list": "all", "rows": 1, "selected": True}


@pytest.mark.asyncio
async def test_rescreen_updates_one_result_row_per_student(client, db_session, setup):
    """Bulk screening reuses stored results: a second pass updates rows and never duplicates them."""
    drive = await published(client, setup)
    await client.post(f"/api/campus/drives/{drive['id']}/screen")
    await client.post(f"/api/campus/drives/{drive['id']}/screen")
    rows = (await db_session.execute(
        select(EligibilityResult).where(EligibilityResult.drive_id == __import__("uuid").UUID(drive["id"]))
    )).scalars().all()
    assert len(rows) == len({r.user_id for r in rows})
