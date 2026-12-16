"""AspirePath 2.0 P1: change requests, link history, sign-up email shortcut and recovery email."""
import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models.institution import MembershipEvent, MembershipRequest, RecoveryEmail, StudentMembership
from app.models.notification import Notification
from app.models.user import UserRole
from app.services.account_deletion import anonymize_user
from app.services.email_service import EmailService
from tests.unit.test_institutions import (  # noqa: F401 (fixtures)
    act_as,
    client,
    db_session,
    link_and_verify,
    link_body,
    make_college,
    make_user,
)


async def approved_link(client, db, user, college, email="ravi@aurora.edu.in", roll="21AU001"):
    link = await link_and_verify(client, user, college, email=email, roll=roll)
    row = await db.get(StudentMembership, uuid.UUID(link["id"]))
    row.status = "approved"
    await db.commit()
    return link


async def events(db, membership_id):
    rows = await db.execute(
        select(MembershipEvent.event).where(MembershipEvent.membership_id == membership_id)
        .order_by(MembershipEvent.created_at, MembershipEvent.id)
    )
    return list(rows.scalars())


# ------------------------------------------------------------------ sign-up email shortcut

@pytest.mark.asyncio
async def test_verified_login_college_email_skips_the_code(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    act_as(student)
    me = (await client.get("/api/institutions/me")).json()
    assert me["suggested_college"]["id"] == str(college.id)

    EmailService._dev_otp_store.pop("ravi@aurora.edu.in", None)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "pending_approval"
    assert EmailService.get_last_dev_otp("ravi@aurora.edu.in") is None  # no code sent
    me = (await client.get("/api/institutions/me")).json()
    assert me["suggested_college"] is None


@pytest.mark.asyncio
async def test_unverified_login_still_needs_the_code(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    student.is_verified = False
    await db_session.commit()
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    assert res.json()["status"] == "pending_email"


@pytest.mark.asyncio
async def test_auto_link_at_sign_up_when_the_college_allows_it(client, db_session):
    college = await make_college(db_session, auto=True)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    assert res.json()["status"] == "approved"
    row = (await db_session.execute(select(StudentMembership))).scalar_one()
    assert await events(db_session, row.id) == ["requested", "auto_approved"]


@pytest.mark.asyncio
async def test_no_suggestion_for_personal_or_faculty_logins(client, db_session):
    await make_college(db_session, domains=(("aurora.edu.in", "student"), ("staff.aurora.edu.in", "faculty")))
    for email in ("ravi@example.com", "t@staff.aurora.edu.in"):
        act_as(await make_user(db_session, email))
        assert (await client.get("/api/institutions/me")).json()["suggested_college"] is None


# ------------------------------------------------------------------ change requests

@pytest.mark.asyncio
async def test_roll_number_change_waits_for_admin_and_keeps_old_values(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    link = await approved_link(client, db_session, student, college)

    act_as(student)
    res = await client.post("/api/institutions/me/student/change", json=link_body(college, roll="21au009"))
    assert res.status_code == 202, res.text
    change = res.json()
    assert change["status"] == "pending_approval"  # same email, no code needed
    assert change["request_type"] == "change_roll"
    assert change["old_roll_number"] == "21AU001" and change["new_roll_number"] == "21AU009"
    me = (await client.get("/api/institutions/me")).json()
    assert me["student"]["roll_number"] == "21AU001"
    assert me["change_request"]["status"] == "pending_approval"

    act_as(admin)
    waiting = (await client.get("/api/admin/institutions/changes?status=pending_approval")).json()
    assert waiting["total"] == 1 and waiting["items"][0]["user_email"] == "ravi@example.com"
    url = f"/api/admin/institutions/changes/{change['id']}/decision"
    res = await client.post(url, json={"action": "approve"})
    assert res.status_code == 200 and res.json()["status"] == "approved"
    assert (await client.post(url, json={"action": "approve"})).status_code == 409

    act_as(student)
    me = (await client.get("/api/institutions/me")).json()
    assert me["student"]["roll_number"] == "21AU009" and me["student"]["status"] == "approved"
    notes = (await db_session.execute(select(Notification.title).where(Notification.user_id == student.id))).scalars()
    assert any("change" in t for t in notes)

    act_as(admin)
    history = (await client.get(f"/api/admin/institutions/students/{link['id']}/history")).json()
    assert [h["event"] for h in history] == [
        "requested", "email_verified", "change_requested", "change_approved",
    ]
    assert history[-1]["actor_name"] == "Test Person"
    assert history[2]["details"]["roll_number"] == "21AU009"


@pytest.mark.asyncio
async def test_college_change_needs_new_email_code_and_moves_the_link(client, db_session):
    old = await make_college(db_session)
    new = await make_college(db_session, auto=True, domains=(("nova.edu", "student"),))
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    await approved_link(client, db_session, student, old)

    act_as(student)
    # The email must belong to the new college.
    bad = await client.post("/api/institutions/me/student/change", json=link_body(new, email="ravi@aurora.edu.in"))
    assert bad.status_code == 400
    res = await client.post("/api/institutions/me/student/change", json=link_body(new, email="ravi@nova.edu", roll="N1"))
    assert res.json()["status"] == "pending_email"
    assert res.json()["request_type"] == "change_institution"
    code = EmailService.get_last_dev_otp("ravi@nova.edu")
    res = await client.post("/api/institutions/me/student/change/verify", json={"code": code})
    assert res.json()["status"] == "pending_approval"  # auto link never applies to changes

    me = (await client.get("/api/institutions/me")).json()
    assert me["student"]["institution_id"] == str(old.id)

    act_as(admin)
    res = await client.post(f"/api/admin/institutions/changes/{res.json()['id']}/decision", json={"action": "approve"})
    assert res.status_code == 200
    row = (await db_session.execute(select(StudentMembership))).scalar_one()
    assert row.institution_id == new.id and row.institutional_email == "ravi@nova.edu" and row.roll_number == "N1"


@pytest.mark.asyncio
async def test_change_rules(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    # No change before the link is approved.
    assert (await client.post("/api/institutions/me/student/change", json=link_body(college))).status_code == 409
    await approved_link(client, db_session, student, college)
    act_as(student)
    assert (await client.post("/api/institutions/me/student/change", json=link_body(college))).status_code == 422
    assert (await client.post("/api/institutions/me/student/change",
                              json=link_body(college, roll="X", consent=False))).status_code == 422

    first = (await client.post("/api/institutions/me/student/change", json=link_body(college, roll="A1"))).json()
    second = (await client.post("/api/institutions/me/student/change", json=link_body(college, roll="A2"))).json()
    statuses = {r.id.hex: r.status for r in (await db_session.execute(select(MembershipRequest))).scalars()}
    assert statuses[first["id"].replace("-", "")] == "cancelled"
    assert statuses[second["id"].replace("-", "")] == "pending_approval"

    res = await client.delete("/api/institutions/me/student/change")
    assert res.status_code == 200
    assert (await client.delete("/api/institutions/me/student/change")).status_code == 404


@pytest.mark.asyncio
async def test_waiting_change_holds_its_roll_number_and_email(client, db_session):
    college = await make_college(db_session)
    first = await make_user(db_session, "first@example.com")
    second = await make_user(db_session, "second@example.com")
    await approved_link(client, db_session, first, college)
    act_as(first)
    res = await client.post("/api/institutions/me/student/change", json=link_body(college, roll="21AU777"))
    assert res.json()["status"] == "pending_approval"

    act_as(second)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email="s@aurora.edu.in", roll="21AU777"))
    assert res.status_code == 409 and "roll number" in res.json()["detail"]


@pytest.mark.asyncio
async def test_reject_needs_reason_and_revoke_cancels_waiting_change(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    link = await approved_link(client, db_session, student, college)
    act_as(student)
    change = (await client.post("/api/institutions/me/student/change", json=link_body(college, roll="B1"))).json()

    act_as(admin)
    url = f"/api/admin/institutions/changes/{change['id']}/decision"
    assert (await client.post(url, json={"action": "reject"})).status_code == 422
    res = await client.post(url, json={"action": "reject", "reason": "Roll number not in our list."})
    assert res.json()["status"] == "rejected"

    act_as(student)
    change = (await client.post("/api/institutions/me/student/change", json=link_body(college, roll="B2"))).json()
    act_as(admin)
    await client.post(f"/api/admin/institutions/students/{link['id']}/decision",
                      json={"action": "revoke", "reason": "Left the college."})
    row = await db_session.get(MembershipRequest, uuid.UUID(change["id"]))
    await db_session.refresh(row)
    assert row.status == "cancelled"


@pytest.mark.asyncio
async def test_students_cannot_use_admin_change_routes(client, db_session):
    student = await make_user(db_session, "s@example.com")
    act_as(student)
    assert (await client.get("/api/admin/institutions/changes")).status_code == 403
    fake = "00000000-0000-0000-0000-000000000001"
    assert (await client.get(f"/api/admin/institutions/students/{fake}/history")).status_code == 403


# ------------------------------------------------------------------ recovery email

@pytest.mark.asyncio
async def test_college_login_is_asked_for_a_recovery_email(client, db_session):
    await make_college(db_session)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    act_as(student)
    assert (await client.get("/api/institutions/me")).json()["recovery"]["needed"] is True

    url = "/api/institutions/me/recovery-email"
    assert (await client.post(url, json={"email": "ravi@aurora.edu.in"})).status_code == 422
    assert (await client.post(url, json={"email": "friend@aurora.edu.in"})).status_code == 422
    await make_user(db_session, "taken@example.com")
    act_as(student)
    assert (await client.post(url, json={"email": "taken@example.com"})).status_code == 409

    res = await client.post(url, json={"email": "Ravi.Home@Example.com"})
    assert res.status_code == 202, res.text
    assert res.json()["pending_email"] == "ravi.home@example.com" and res.json()["needed"] is True
    code = EmailService.get_last_dev_otp("ravi.home@example.com")
    res = await client.post(f"{url}/verify", json={"code": code})
    assert res.status_code == 200
    assert res.json() == {"email": "ravi.home@example.com", "pending_email": None, "needed": False}


@pytest.mark.asyncio
async def test_personal_login_is_not_asked(client, db_session):
    await make_college(db_session)
    act_as(await make_user(db_session, "ravi@example.com"))
    assert (await client.get("/api/institutions/me")).json()["recovery"]["needed"] is False


@pytest.mark.asyncio
async def test_recovery_email_resets_the_password(client, db_session):
    await make_college(db_session)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    db_session.add(RecoveryEmail(user_id=student.id, email="ravi.home@example.com", otp_attempts=0,
                                 verified_at=datetime.now(timezone.utc)))
    await db_session.commit()

    res = await client.post("/api/auth/forgot-password", json={"email": "ravi.home@example.com"})
    assert res.status_code == 200
    otp = EmailService.get_last_dev_otp("ravi.home@example.com")
    assert otp
    res = await client.post("/api/auth/verify-reset-otp", json={"email": "ravi.home@example.com", "otp": otp})
    assert res.status_code == 200, res.text
    res = await client.post("/api/auth/reset-password", json={
        "email": "ravi.home@example.com", "reset_token": res.json()["reset_token"], "new_password": "NewStrongPass456!",
    })
    assert res.status_code == 200, res.text
    res = await client.post("/api/auth/login", json={"email": "ravi@aurora.edu.in", "password": "NewStrongPass456!"})
    assert res.status_code == 200, res.text


@pytest.mark.asyncio
async def test_unverified_recovery_email_cannot_reset(client, db_session):
    student = await make_user(db_session, "ravi@aurora.edu.in")
    db_session.add(RecoveryEmail(user_id=student.id, pending_email="ravi.home@example.com", otp_attempts=0))
    await db_session.commit()
    EmailService._dev_otp_store.pop("ravi.home@example.com", None)
    await client.post("/api/auth/forgot-password", json={"email": "ravi.home@example.com"})
    assert EmailService.get_last_dev_otp("ravi.home@example.com") is None


# ------------------------------------------------------------------ deletion

@pytest.mark.asyncio
async def test_account_deletion_removes_changes_history_and_recovery(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    await approved_link(client, db_session, student, college)
    act_as(student)
    await client.post("/api/institutions/me/student/change", json=link_body(college, roll="Z1"))
    db_session.add(RecoveryEmail(user_id=student.id, email="r@example.org", otp_attempts=0))
    await db_session.commit()
    await anonymize_user(db_session, student)
    await db_session.commit()
    for model in (MembershipRequest, MembershipEvent, RecoveryEmail):
        assert (await db_session.execute(select(model))).first() is None


@pytest.mark.asyncio
async def test_a_change_the_student_just_cancelled_is_not_approved(client, db_session):
    from fastapi import HTTPException
    from sqlalchemy import update
    from app.services import institutions as service

    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    link = await approved_link(client, db_session, student, college)
    act_as(student)
    change = (await client.post("/api/institutions/me/student/change", json=link_body(college, roll="21au009"))).json()

    stale = await db_session.get(MembershipRequest, uuid.UUID(change["id"]))
    # The student cancels after the admin opened the request.
    await db_session.execute(
        update(MembershipRequest).where(MembershipRequest.id == stale.id).values(status="cancelled")
        .execution_options(synchronize_session=False)
    )
    with pytest.raises(HTTPException) as caught:
        await service.decide_change(db_session, stale, "approve", None, admin)
    assert caught.value.status_code == 409
    row = (await db_session.execute(
        select(StudentMembership.roll_number).where(StudentMembership.id == uuid.UUID(link["id"]))
    )).scalar_one()
    assert row == "21AU001"


@pytest.mark.asyncio
async def test_a_link_another_admin_just_rejected_is_not_approved(client, db_session):
    from fastapi import HTTPException
    from sqlalchemy import update
    from app.services import institutions as service

    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    link = await link_and_verify(client, student, college)
    stale = await db_session.get(StudentMembership, uuid.UUID(link["id"]))
    stale.status = "pending_approval"
    await db_session.commit()
    await db_session.refresh(stale)
    await db_session.execute(
        update(StudentMembership).where(StudentMembership.id == stale.id).values(status="rejected")
        .execution_options(synchronize_session=False)
    )
    with pytest.raises(HTTPException) as caught:
        await service.decide(db_session, stale, "approve", None, admin)
    assert caught.value.status_code == 409
