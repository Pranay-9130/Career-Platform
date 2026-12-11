"""AspirePath 2.0 P5: dashboard campus summary for every college link state."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.institution import MembershipRequest, StudentMembership
from app.models.user import UserRole
from tests.unit.test_campus_drives import new_drive, setup, student_with  # noqa: F401
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401

URL = "/api/campus/my/summary"


async def membership_of(db, user):
    return (await db.execute(select(StudentMembership).where(StudentMembership.user_id == user.id))).scalar_one()


@pytest.mark.asyncio
async def test_no_link(client, db_session):
    act_as(await make_user(db_session, "solo@example.com"))
    data = (await client.get(URL)).json()
    assert data["state"] == "none" and data["upcoming"] == []


@pytest.mark.asyncio
@pytest.mark.parametrize("status,reason", [
    ("pending_email", None), ("pending_approval", None), ("rejected", "Roll number not found"), ("revoked", "Left college"),
])
async def test_waiting_and_closed_states(client, db_session, setup, status, reason):
    row = await membership_of(db_session, setup["good"])
    row.status, row.reason = status, reason
    await db_session.commit()
    act_as(setup["good"])
    data = (await client.get(URL)).json()
    assert data["state"] == status and data["reason"] == reason
    assert data["counts"]["open_drives"] == 0


@pytest.mark.asyncio
async def test_paused_college(client, db_session, setup):
    setup["college"].status = "disabled"
    await db_session.commit()
    act_as(setup["good"])
    assert (await client.get(URL)).json()["state"] == "college_paused"


@pytest.mark.asyncio
async def test_change_pending_still_shows_drives(client, db_session, setup):
    row = await membership_of(db_session, setup["good"])
    db_session.add(MembershipRequest(
        user_id=setup["good"].id, membership_id=row.id, request_type="roll_number", new_institution_id=row.institution_id,
        institutional_email=row.institutional_email, old_email=row.institutional_email, old_roll_number="21AU001",
        new_roll_number="21AU101", consent_at=datetime.now(timezone.utc), status="pending_approval", otp_attempts=0,
    ))
    await db_session.commit()
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    act_as(setup["good"])
    data = (await client.get(URL)).json()
    assert data["state"] == "change_pending" and data["counts"]["eligible"] == 1


@pytest.mark.asyncio
async def test_approved_counts_and_upcoming(client, db_session, setup):
    act_as(setup["teacher"])
    soon = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    later = (datetime.now(timezone.utc) + timedelta(days=9)).isoformat()
    a = await new_drive(client, title="Later role", deadline=later)
    b = await new_drive(client, title="Soon role", deadline=soon)
    c = await new_drive(client, title="Draft role")
    for d in (a, b):
        await client.post(f"/api/campus/drives/{d['id']}/publish")
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{b['id']}/interest")
    data = (await client.get(URL)).json()
    assert data["state"] == "approved" and data["college"] == "Aurora University"
    assert data["counts"] == {"open_drives": 2, "eligible": 2, "interested": 1, "shortlisted": 0}
    assert [d["title"] for d in data["upcoming"]] == ["Soon role", "Later role"]
    assert data["upcoming"][0]["application"] == "interested"
    assert c["id"] not in [d["id"] for d in data["upcoming"]]


@pytest.mark.asyncio
async def test_admin_gets_403(client, db_session):
    act_as(await make_user(db_session, "admin@example.com", role=UserRole.ADMIN))
    assert (await client.get(URL)).status_code == 403
