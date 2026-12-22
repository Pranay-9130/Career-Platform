"""Failing-first tests for CR-05 campus drives upgrade."""
from datetime import datetime, timedelta, timezone

import pytest

from app.models.campus_drive import CampusDrive, EligibilityCriteria
from app.models.institution import StudentMembership
from app.models.notification import Notification
from app.models.placement_profile import PlacementProfile
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_p0_tpu_workflows import make_faculty


@pytest.mark.asyncio
async def test_existing_drive_with_empty_new_fields_and_private_recruiter_contact(client, db_session):
    college = await make_college(db_session, status="approved", auto=True)
    faculty = await make_faculty(db_session, college, "cr05-tpu@example.com")
    student = await make_user(db_session, "cr05-stu@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add(StudentMembership(user_id=student.id, institution_id=college.id, institutional_email=student.email, roll_number="C1", consent_at=now, status="approved", otp_attempts=0))
    db_session.add(PlacementProfile(user_id=student.id, institution_id=college.id, degree="B.Tech", branch="CSE", graduation_year=2027, cgpa=8.2, cgpa_scale="10", verification={"degree": "verified", "branch": "verified", "graduation_year": "verified", "cgpa": "verified"}, wizard_step=8, completed_at=now))
    await db_session.commit()

    act_as(faculty)
    created = await client.post(
        "/api/campus/drives",
        json={
            "title": "SDE 1",
            "company_name": "Acme",
            "recruiter_contact": "hr-private@acme.com",
            "employment_type": "full_time",
            "drive_type": "on_campus",
            "work_mode": "hybrid",
            "vacancies": 5,
            "rounds": [{"name": "Online Test", "kind": "assessment", "venue_or_link": "Lab 1"}],
            "criteria": {"degrees": ["B.Tech"], "branches": ["CSE"], "min_cgpa": 7.5, "enabled_criteria": ["degrees", "branches"]},
        },
    )
    assert created.status_code == 201, created.text
    drive = created.json()
    assert drive["recruiter_contact"] == "hr-private@acme.com"
    assert (await client.post(f"/api/campus/drives/{drive['id']}/publish")).status_code == 200

    # Student sees drive, never sees recruiter_contact
    act_as(student)
    my = (await client.get("/api/campus/my/drives")).json()
    assert len(my["drives"]) == 1
    assert "recruiter_contact" not in my["drives"][0]
    assert my["drives"][0]["result"] == "eligible"


@pytest.mark.asyncio
async def test_manual_override_round_results_material_change_and_cancel_reason(client, db_session):
    college_a = await make_college(db_session, status="approved", auto=True)
    faculty_a = await make_faculty(db_session, college_a, "cr05-a@example.com")
    s1 = await make_user(db_session, "s1-cr05@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add(StudentMembership(user_id=s1.id, institution_id=college_a.id, institutional_email=s1.email, roll_number="R101", consent_at=now, status="approved", otp_attempts=0))
    db_session.add(PlacementProfile(user_id=s1.id, institution_id=college_a.id, degree="B.Tech", branch="CSE", graduation_year=2027, cgpa=8.5, cgpa_scale="10", verification={"degree": "verified", "branch": "verified", "graduation_year": "verified", "cgpa": "verified"}, wizard_step=8, completed_at=now))
    await db_session.commit()

    act_as(faculty_a)
    drive = (await client.post("/api/campus/drives", json={
        "title": "Backend Engineer",
        "company_name": "Beta",
        "deadline": (now + timedelta(days=10)).isoformat(),
        "rounds": [{"name": "Technical Round", "kind": "technical"}],
        "criteria": {"min_cgpa": 9.0},
    })).json()
    await client.post(f"/api/campus/drives/{drive['id']}/publish")

    # Student is ineligible (8.5 < 9.0); override requires reason and preserves original result
    bad_override = await client.post(f"/api/campus/drives/{drive['id']}/override", json={"user_id": str(s1.id), "result": "eligible", "reason": ""})
    assert bad_override.status_code == 422

    ok_override = await client.post(f"/api/campus/drives/{drive['id']}/override", json={"user_id": str(s1.id), "result": "eligible", "reason": "Dean exception"})
    assert ok_override.status_code == 200, ok_override.text
    assert ok_override.json()["original_result"] == "ineligible"
    assert ok_override.json()["override_result"] == "eligible"

    # Student expresses interest
    act_as(s1)
    assert (await client.post(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 200

    # Faculty records round attendance and pass
    act_as(faculty_a)
    rr = await client.put(f"/api/campus/drives/{drive['id']}/round-result", json={
        "user_id": str(s1.id),
        "round_name": "Technical Round",
        "attendance": "present",
        "status": "pass",
        "notes": "Strong system design",
    })
    assert rr.status_code == 200, rr.text

    # Bulk round result import
    csv_text = "roll_number,round_name,attendance,status,notes\nR101,Technical Round,present,pass,Updated via CSV"
    prev = (await client.post(f"/api/campus/drives/{drive['id']}/round-results/import", json={"csv_text": csv_text})).json()
    conf = await client.post(f"/api/campus/drives/{drive['id']}/round-results/import", json={"csv_text": csv_text, "preview_token": prev["preview_token"]})
    assert conf.status_code == 200, conf.text
    assert conf.json()["updated"] == 1

    # Material change after publish warns and preserves application
    upd = await client.put(f"/api/campus/drives/{drive['id']}", json={"deadline": (now + timedelta(days=12)).isoformat()})
    assert upd.status_code == 200, upd.text
    assert upd.json().get("material_change_warning")

    # Overview counts reflect real records (not treating registration as placement)
    ov = (await client.get("/api/campus/overview")).json()
    assert ov["active_registrations"] >= 1
    assert ov["final_selections"] == 0

    # Cancel requires reason
    assert (await client.post(f"/api/campus/drives/{drive['id']}/cancel", json={})).status_code == 422
    cancelled = await client.post(f"/api/campus/drives/{drive['id']}/cancel", json={"reason": "Role filled"})
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
