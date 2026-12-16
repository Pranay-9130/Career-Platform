"""AspirePath 2.0 P2: placement profile wizard, progress, verification and academic change requests."""
import pytest
from sqlalchemy import select

from app.models.institution import FacultyMembership, StudentMembership
from app.models.notification import Notification
from app.models.placement_profile import AcademicChangeRequest, PlacementProfile
from app.models.resume import Resume
from app.models.user import UserRole
from app.services.account_deletion import anonymize_user
from tests.unit.test_institutions import (  # noqa: F401 (fixtures)
    act_as,
    client,
    db_session,
    make_college,
    make_user,
)

URL = "/api/placement-profile/me"


async def save(client, step, values, note=None, expect=200):
    body = {"values": values}
    if note:
        body["note"] = note
    res = await client.put(f"{URL}/steps/{step}", json=body)
    assert res.status_code == expect, res.text
    return res.json()


async def link_student(db, user, college, roll="21AU001"):
    from datetime import datetime, timezone
    db.add(StudentMembership(user_id=user.id, institution_id=college.id, institutional_email=f"{roll}@aurora.edu.in",
                             roll_number=roll, consent_at=datetime.now(timezone.utc), status="approved", otp_attempts=0))
    await db.commit()


async def make_faculty(db, college, email="t@staff.aurora.edu.in"):
    teacher = await make_user(db, email.replace("@staff.aurora.edu.in", "@example.com"))
    db.add(FacultyMembership(user_id=teacher.id, institution_id=college.id, institutional_email=email,
                             designation="Placement officer", proof_note="", status="approved", otp_attempts=0))
    await db.commit()
    return teacher


FULL = {
    1: {"full_name": "Ravi Kumar", "phone": "+91 98765 43210", "current_city": "Hyderabad"},
    2: {"degree": "B.Tech", "branch": "CSE", "specialization": None, "graduation_year": 2027},
    3: {"cgpa": 8.4, "cgpa_scale": "10", "tenth_score": 92, "tenth_scale": "percent",
        "twelfth_route": "diploma", "diploma_score": 81.5, "diploma_scale": "percent"},
    4: {"active_backlogs": 0, "historical_backlogs": 1, "education_gap_months": 0},
    5: {"skills": ["Python", "python", " SQL "]},
    6: {"has_experience": False},
    7: {"github_url": "https://github.com/ravi", "linkedin_url": None, "portfolio_url": None},
    8: {"placement_status": "looking", "preferences": {"roles": ["Backend developer"], "job_types": ["full_time", "bogus"]}},
}


# ------------------------------------------------------------------ wizard and progress

@pytest.mark.asyncio
async def test_new_profile_is_empty_and_numbers_are_unknown_not_zero(client, db_session):
    act_as(await make_user(db_session, "ravi@example.com"))
    data = (await client.get(URL)).json()
    assert data["wizard_step"] == 1
    assert data["values"]["cgpa"] is None and data["values"]["active_backlogs"] is None
    assert data["progress"]["percent"] == 6  # only the name from sign-up (1 of 18)
    assert [s["name"] for s in data["steps"]][:3] == ["Personal", "Education", "Academics"]
    state = (await client.get(f"{URL}/state")).json()
    assert state["complete"] is False and state["started"] is False
    assert state["missing"][0]["field"] == "phone" and state["missing"][0]["step"] == 1


@pytest.mark.asyncio
async def test_full_wizard_reaches_100_and_reuses_existing_tables(client, db_session):
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    for step in range(1, 8):
        data = await save(client, step, FULL[step])
        assert data["wizard_step"] == step + 1
    db_session.add(Resume(user_id=student.id, title="My resume", personal_info={}, education=[], projects=[],
                          skills=[], certifications=[], experience=[{"role": "Intern", "company": "Acme"}]))
    await db_session.commit()
    data = await save(client, 8, FULL[8])
    assert data["progress"]["percent"] == 100, data["progress"]["missing"]
    assert data["completed_at"] is not None
    assert data["values"]["skills"] == ["Python", "SQL"]  # stored on the career profile, no copy
    assert data["values"]["preferences"]["job_types"] == ["full_time"]
    assert data["resume"]["experience"] == ["Intern, Acme"]
    assert data["values"]["full_name"] == "Ravi Kumar"
    # 12th does not apply to a diploma student, so it is not counted as missing.
    assert "twelfth_score" not in [m["field"] for m in data["progress"]["missing"]]
    state = (await client.get(f"{URL}/state")).json()
    assert state["complete"] is True and state["placement_percent"] == 100
    assert state["career_percent"] > 0


@pytest.mark.asyncio
async def test_not_applicable_12th_counts_as_answered(client, db_session):
    act_as(await make_user(db_session, "ravi@example.com"))
    data = await save(client, 3, {"twelfth_route": "not_applicable"})
    missing = [m["field"] for m in data["progress"]["missing"]]
    assert "twelfth_route" not in missing and "twelfth_score" not in missing and "diploma_score" not in missing


@pytest.mark.asyncio
async def test_zero_backlogs_is_an_answer(client, db_session):
    act_as(await make_user(db_session, "ravi@example.com"))
    data = await save(client, 4, {"active_backlogs": 0, "historical_backlogs": 0, "education_gap_months": 0})
    missing = [m["field"] for m in data["progress"]["missing"]]
    assert "active_backlogs" not in missing and data["values"]["active_backlogs"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("step,values", [
    (3, {"cgpa": 11, "cgpa_scale": "10"}),
    (3, {"cgpa": 8}),  # no scale
    (3, {"tenth_score": 101, "tenth_scale": "percent"}),
    (3, {"cgpa_scale": "7"}),
    (3, {"twelfth_route": "college"}),
    (4, {"active_backlogs": -1}),
    (4, {"active_backlogs": 1.5}),
    (4, {"active_backlogs": 3, "historical_backlogs": 1}),
    (2, {"graduation_year": 1990}),
    (1, {"phone": "call me"}),
    (1, {"full_name": " "}),
    (1, {"cgpa": 9}),  # another step's field
    (7, {"github_url": "javascript:alert(1)"}),
    (7, {"portfolio_url": "not a link"}),
    (8, {"placement_status": "maybe"}),
])
async def test_step_validation(client, db_session, step, values):
    act_as(await make_user(db_session, "ravi@example.com"))
    await save(client, step, values, expect=422)


@pytest.mark.asyncio
async def test_unknown_step_and_admins(client, db_session):
    act_as(await make_user(db_session, "ravi@example.com"))
    assert (await client.put(f"{URL}/steps/9", json={"values": {}})).status_code == 404
    act_as(await make_user(db_session, "admin@example.com", UserRole.ADMIN))
    assert (await client.get(URL)).status_code == 403


@pytest.mark.asyncio
async def test_college_comes_from_the_approved_link_only(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    assert (await client.get(URL)).json()["college"] is None
    await link_student(db_session, student, college)
    assert (await client.get(URL)).json()["college"]["name"] == "Aurora University"


# ------------------------------------------------------------------ verification and changes

@pytest.mark.asyncio
async def test_verified_value_stays_until_faculty_approves_the_change(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    await link_student(db_session, student, college)
    teacher = await make_faculty(db_session, college)
    act_as(student)
    await save(client, 3, {"cgpa": 8.1, "cgpa_scale": "10"})

    act_as(teacher)
    res = await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["cgpa", "cgpa_scale"]})
    assert res.status_code == 200 and res.json()["verification"]["cgpa"] == "verified"
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["tenth_score"]})).status_code == 409
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["phone"]})).status_code == 422

    act_as(student)
    data = await save(client, 3, {"cgpa": 8.6, "cgpa_scale": "10"}, note="Semester 6 results")
    assert data["requested"] == ["cgpa"]
    assert data["values"]["cgpa"] == 8.1  # the verified value stays
    assert data["pending_changes"][0]["new_value"] == 8.6
    # Asking again replaces the waiting request.
    data = await save(client, 3, {"cgpa": 8.7, "cgpa_scale": "10"})
    assert len(data["pending_changes"]) == 1 and data["pending_changes"][0]["new_value"] == 8.7

    act_as(teacher)
    waiting = (await client.get("/api/campus/academic-changes")).json()
    assert len(waiting) == 1 and waiting[0]["user_email"] == "ravi@example.com"
    url = f"/api/campus/academic-changes/{waiting[0]['id']}/decision"
    assert (await client.post(url, json={"action": "reject"})).status_code == 422
    res = await client.post(url, json={"action": "approve"})
    assert res.status_code == 200 and res.json()["status"] == "approved"
    assert (await client.post(url, json={"action": "approve"})).status_code == 409

    act_as(student)
    data = (await client.get(URL)).json()
    assert data["values"]["cgpa"] == 8.7 and data["verification"]["cgpa"] == "verified"
    assert data["pending_changes"] == []
    note = (await db_session.execute(select(Notification.title).where(Notification.user_id == student.id))).scalars().first()
    assert "CGPA" in note


@pytest.mark.asyncio
async def test_unverified_fields_save_straight_away(client, db_session):
    act_as(await make_user(db_session, "ravi@example.com"))
    await save(client, 3, {"cgpa": 8.1, "cgpa_scale": "10"})
    data = await save(client, 3, {"cgpa": 8.3, "cgpa_scale": "10"})
    assert data["values"]["cgpa"] == 8.3 and data["requested"] == []
    assert data["verification"]["cgpa"] == "self_reported"


@pytest.mark.asyncio
async def test_student_can_cancel_a_waiting_change(client, db_session):
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    act_as(student)
    await save(client, 4, {"active_backlogs": 1, "historical_backlogs": 1})
    act_as(admin)  # admins can verify any student
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["active_backlogs"]})).status_code == 200
    act_as(student)
    data = await save(client, 4, {"active_backlogs": 0})
    change_id = data["pending_changes"][0]["id"]
    assert (await client.delete(f"{URL}/changes/{change_id}")).status_code == 200
    assert (await client.delete(f"{URL}/changes/{change_id}")).status_code == 409
    act_as(admin)
    assert (await client.get("/api/campus/academic-changes")).json() == []


# ------------------------------------------------------------------ cross-college access

@pytest.mark.asyncio
async def test_faculty_cannot_reach_students_of_another_college(client, db_session):
    aurora = await make_college(db_session)
    nova = await make_college(db_session, auto=True, domains=(("nova.edu", "student"),))
    student = await make_user(db_session, "ravi@example.com")
    await link_student(db_session, student, aurora)
    act_as(student)
    await save(client, 3, {"cgpa": 8.1, "cgpa_scale": "10"})
    own = await make_faculty(db_session, aurora)
    other = await make_faculty(db_session, nova, email="o@staff.aurora.edu.in")

    act_as(own)
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["cgpa"]})).status_code == 200
    act_as(student)
    await save(client, 3, {"cgpa": 9.0, "cgpa_scale": "10"})
    change_id = (await db_session.execute(select(AcademicChangeRequest.id))).scalar_one()

    act_as(other)
    assert (await client.get(f"/api/campus/students/{student.id}/placement-profile")).status_code == 404
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["cgpa"]})).status_code == 404
    assert (await client.get("/api/campus/academic-changes")).json() == []
    assert (await client.post(f"/api/campus/academic-changes/{change_id}/decision",
                              json={"action": "approve"})).status_code == 404

    act_as(own)
    assert (await client.get(f"/api/campus/students/{student.id}/placement-profile")).status_code == 200


@pytest.mark.asyncio
async def test_students_and_unapproved_faculty_cannot_review(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    assert (await client.get("/api/campus/academic-changes")).status_code == 403
    waiting = await make_user(db_session, "w@example.com")
    db_session.add(FacultyMembership(user_id=waiting.id, institution_id=college.id, institutional_email="w@staff.aurora.edu.in",
                                     designation="HoD", proof_note="", status="pending_approval", otp_attempts=0))
    await db_session.commit()
    act_as(waiting)
    assert (await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["cgpa"]})).status_code == 403


@pytest.mark.asyncio
async def test_removed_link_ends_faculty_access_to_the_student(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    await link_student(db_session, student, college)
    teacher = await make_faculty(db_session, college)
    act_as(student)
    await client.get(URL)
    link = (await db_session.execute(select(StudentMembership))).scalar_one()
    link.status = "revoked"
    await db_session.commit()
    act_as(teacher)
    assert (await client.get(f"/api/campus/students/{student.id}/placement-profile")).status_code == 404


# ------------------------------------------------------------------ deletion

@pytest.mark.asyncio
async def test_account_deletion_removes_placement_data(client, db_session):
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    act_as(student)
    await save(client, 4, {"active_backlogs": 1, "historical_backlogs": 1})
    act_as(admin)
    await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["active_backlogs"]})
    act_as(student)
    await save(client, 4, {"active_backlogs": 0})
    await anonymize_user(db_session, student)
    await db_session.commit()
    for model in (PlacementProfile, AcademicChangeRequest):
        assert (await db_session.execute(select(model))).first() is None


async def test_a_change_another_reviewer_just_rejected_is_not_approved(client, db_session):
    import uuid
    from fastapi import HTTPException
    from sqlalchemy import update
    from app.services import placement_profile as service

    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    await link_student(db_session, student, college)
    teacher = await make_faculty(db_session, college)
    student_id = student.id
    act_as(student)
    await save(client, 3, {"cgpa": 8.1, "cgpa_scale": "10"})
    act_as(teacher)
    await client.post(f"/api/campus/students/{student.id}/verify", json={"fields": ["cgpa", "cgpa_scale"]})
    act_as(student)
    await save(client, 3, {"cgpa": 9.9, "cgpa_scale": "10"})

    act_as(teacher)
    waiting = (await client.get("/api/campus/academic-changes")).json()
    stale = await db_session.get(AcademicChangeRequest, uuid.UUID(waiting[0]["id"]))
    # Another reviewer's rejection lands after this reviewer loaded the request.
    await db_session.execute(
        update(AcademicChangeRequest).where(AcademicChangeRequest.id == stale.id).values(status="rejected")
        .execution_options(synchronize_session=False)
    )
    assert stale.status == "pending"

    with pytest.raises(HTTPException) as caught:
        await service.decide_change(db_session, teacher, stale.id, "approve", None)
    assert caught.value.status_code == 409
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student_id))).scalar_one()
    await db_session.refresh(profile)
    assert profile.cgpa == 8.1
