"""Failing-first tests for P0 corrections CR-02, CR-03, and CR-04."""
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models.institution import (
    FacultyMembership,
    Institution,
    InstitutionDomain,
    StudentMembership,
    StudentRoster,
)
from app.models.notification import Notification
from app.models.placement_profile import PlacementProfile
from app.models.user import UserRole
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401


async def make_faculty(db, college, email="tpu@example.com"):
    teacher = await make_user(db, email)
    db.add(
        FacultyMembership(
            user_id=teacher.id,
            institution_id=college.id,
            institutional_email=f"{teacher.id.hex[:8]}@staff.aurora.edu.in",
            designation="Placement Officer",
            proof_note="",
            status="approved",
            otp_attempts=0,
        )
    )
    await db.commit()
    return teacher


async def import_roster(client, college, text, **extra):
    path = f"/api/institutions/{college.id}/roster/import"
    preview = await client.post(path, json={"csv_text": text, **extra})
    assert preview.status_code == 200, preview.text
    token = preview.json()["preview_token"]
    done = await client.post(path, json={"csv_text": text, "preview_token": token, **extra})
    assert done.status_code == 200, done.text
    return done.json()["counts"]


# ------------------------------------------------------------------ CR-02

@pytest.mark.asyncio
async def test_institutional_email_with_roster_match_auto_approves_even_on_shared_domain(client, db_session):
    admin = await make_user(db_session, "cr02-admin@example.com", UserRole.ADMIN)
    college = await make_college(db_session, auto=False, domains=(("aurora.edu.in", "shared"),))
    act_as(admin)
    assert (await client.patch(f"/api/admin/institutions/{college.id}", json={"roster_enabled": True})).status_code == 200
    await import_roster(
        client,
        college,
        "full_name,roll_number,email,degree,branch,graduation_year\n"
        "Asha,21AU101,asha@aurora.edu.in,B.Tech,CSE,2027",
    )
    student = await make_user(db_session, "asha@aurora.edu.in")
    act_as(student)
    res = await client.post(
        "/api/institutions/me/student",
        json={
            "institution_id": str(college.id),
            "college_email": "asha@aurora.edu.in",
            "roll_number": "21AU101",
            "verification_route": "institutional",
            "consent": True,
        },
    )
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "approved"


@pytest.mark.asyncio
async def test_tpu_faculty_queue_decides_shared_domain_and_blocks_other_college(client, db_session):
    college_a = await make_college(db_session, status="approved", auto=False, domains=(("a.edu.in", "shared"),))
    college_b = Institution(name="Beta Tech", slug="beta-tech", status="approved", auto_link_enabled=False)
    db_session.add(college_b)
    await db_session.commit()
    db_session.add(InstitutionDomain(institution_id=college_b.id, domain="b.edu.in", kind="shared"))
    await db_session.commit()

    faculty_a = await make_faculty(db_session, college_a, "tpu-a@example.com")
    faculty_b = await make_faculty(db_session, college_b, "tpu-b@example.com")
    student = await make_user(db_session, "shared.stu@a.edu.in")

    act_as(student)
    res = await client.post(
        "/api/institutions/me/student",
        json={
            "institution_id": str(college_a.id),
            "college_email": "shared.stu@a.edu.in",
            "roll_number": "21A001",
            "verification_route": "institutional",
            "consent": True,
        },
    )
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "pending_approval"
    membership_id = res.json()["id"]

    # Wrong role (student) gets 403
    assert (await client.get("/api/institutions/faculty/student-links")).status_code == 403

    # Another college's faculty cannot see it and gets 404 on decision
    act_as(faculty_b)
    assert (await client.get("/api/institutions/faculty/student-links")).json()["total"] == 0
    assert (
        await client.post(
            f"/api/institutions/faculty/student-links/{membership_id}/decision",
            json={"action": "approve"},
        )
    ).status_code == 404

    # Own college TPU faculty sees and approves it
    act_as(faculty_a)
    queue = (await client.get("/api/institutions/faculty/student-links")).json()
    assert queue["total"] == 1
    assert queue["items"][0]["id"] == membership_id

    ok = await client.post(
        f"/api/institutions/faculty/student-links/{membership_id}/decision",
        json={"action": "approve", "reason": "Verified ID card"},
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["status"] == "approved"

    # Repeat call returns 409
    again = await client.post(
        f"/api/institutions/faculty/student-links/{membership_id}/decision",
        json={"action": "approve"},
    )
    assert again.status_code == 409


@pytest.mark.asyncio
async def test_recheck_pending_auto_links_exact_matches_only_and_is_idempotent(client, db_session):
    admin = await make_user(db_session, "recheck-admin@example.com", UserRole.ADMIN)
    college = await make_college(db_session, auto=True, domains=(("aurora.edu.in", "student"),))
    exact_user = await make_user(db_session, "exact@aurora.edu.in")
    manual_user = await make_user(db_session, "manual@gmail.com")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(
            user_id=exact_user.id,
            institution_id=college.id,
            institutional_email="exact@aurora.edu.in",
            roll_number="R-EXACT",
            verification_route="institutional",
            email_verified_at=now,
            consent_at=now,
            status="pending_approval",
            otp_attempts=0,
        ),
        StudentMembership(
            user_id=manual_user.id,
            institution_id=college.id,
            institutional_email="manual@gmail.com",
            roll_number="R-MANUAL",
            verification_route="manual",
            email_verified_at=now,
            consent_at=now,
            status="pending_approval",
            otp_attempts=0,
        ),
    ])
    await db_session.commit()

    act_as(admin)
    first = await client.post("/api/admin/institutions/students/recheck-pending")
    assert first.status_code == 200, first.text
    assert first.json()["approved"] == 1
    assert first.json()["remaining_for_tpu"] == 1

    # Safe to run twice
    second = await client.post("/api/admin/institutions/students/recheck-pending")
    assert second.status_code == 200, second.text
    assert second.json()["approved"] == 0


# ------------------------------------------------------------------ CR-03

@pytest.mark.asyncio
async def test_roster_filters_cohort_export_and_history_actor(client, db_session):
    admin = await make_user(db_session, "cr03-admin@example.com", UserRole.ADMIN)
    college = await make_college(db_session)
    act_as(admin)
    assert (await client.patch(f"/api/admin/institutions/{college.id}", json={"roster_enabled": True})).status_code == 200
    faculty = await make_faculty(db_session, college, "cr03-tpu@example.com")
    other_college = Institution(name="Other College", slug="other-cr03", status="approved", roster_enabled=True)
    db_session.add(other_college)
    await db_session.commit()
    other_faculty = await make_faculty(db_session, other_college, "other-cr03-tpu@example.com")

    act_as(faculty)
    counts = await import_roster(
        client,
        college,
        "full_name,roll_number,email,section\n"
        "Alice,21R1,r1@example.com,A\n"
        "Bob,21R2,r2@example.com,B",
        cohort_degree="B.Tech",
        cohort_branch="CSE",
        cohort_graduation_year=2027,
    )
    assert counts["new"] == 2
    row_r1 = (await db_session.execute(select(StudentRoster).where(StudentRoster.roll_number == "21R1"))).scalar_one()
    row_r1.full_name = "=cmd|calc"
    await db_session.commit()

    # Filtered list + X-Total-Count
    filtered = await client.get(
        f"/api/institutions/{college.id}/roster",
        params={"branch": "CSE", "section": "A", "graduation_year": 2027, "claim_status": "unclaimed"},
    )
    assert filtered.status_code == 200, filtered.text
    assert filtered.headers.get("X-Total-Count") == "1"
    assert [r["roll_number"] for r in filtered.json()] == ["21R1"]
    assert filtered.json()[0]["degree"] == "B.Tech"

    # Scoped export with formula injection protection
    export_res = await client.get(f"/api/institutions/{college.id}/roster/export", params={"section": "A"})
    assert export_res.status_code == 200, export_res.text
    assert "'=cmd|calc" in export_res.text
    assert "21R2" not in export_res.text

    # History returns actor name/email
    history = (await client.get(f"/api/institutions/{college.id}/roster/history")).json()
    assert len(history) == 1
    assert history[0]["actor_email"] == "cr03-tpu@example.com"

    # Another college's faculty is blocked (403 or 404)
    act_as(other_faculty)
    assert (await client.get(f"/api/institutions/{college.id}/roster/export")).status_code in (403, 404)


# ------------------------------------------------------------------ CR-04

@pytest.mark.asyncio
async def test_bulk_profile_acceptance_validation_staleness_and_scope(client, db_session):
    college_a = await make_college(db_session, status="approved", auto=True)
    college_b = Institution(name="College B", slug="college-b-cr04", status="approved")
    db_session.add(college_b)
    await db_session.commit()

    faculty_a = await make_faculty(db_session, college_a, "cr04-tpu-a@example.com")
    s1 = await make_user(db_session, "s1@aurora.edu.in")
    s2 = await make_user(db_session, "s2@aurora.edu.in")
    s_other = await make_user(db_session, "sother@b.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(user_id=s1.id, institution_id=college_a.id, institutional_email=s1.email, roll_number="S1", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s2.id, institution_id=college_a.id, institutional_email=s2.email, roll_number="S2", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s_other.id, institution_id=college_b.id, institutional_email=s_other.email, roll_number="SO", consent_at=now, status="approved", otp_attempts=0),
        PlacementProfile(
            user_id=s1.id, institution_id=college_a.id, degree="B.Tech", branch="CSE", graduation_year=2027,
            cgpa=8.5, cgpa_scale="10", verification={"cgpa": "self_reported"}, wizard_step=8, completed_at=now,
        ),
        PlacementProfile(
            user_id=s2.id, institution_id=college_a.id, degree="B.Tech", branch="CSE", graduation_year=2027,
            verification={}, wizard_step=2, completed_at=None,  # incomplete
        ),
        PlacementProfile(
            user_id=s_other.id, institution_id=college_b.id, degree="B.Tech", branch="CSE", graduation_year=2027,
            cgpa=9.0, cgpa_scale="10", verification={"cgpa": "self_reported"}, wizard_step=8, completed_at=now,
        ),
    ])
    await db_session.commit()

    # Wrong role gets 403
    act_as(s1)
    assert (
        await client.post(
            "/api/campus/students/bulk-decision",
            json={"action": "approve", "attestation": True, "items": [{"user_id": str(s1.id), "expected_state": "any"}]},
        )
    ).status_code == 403

    act_as(faculty_a)
    directory = (await client.get("/api/campus/students")).json()
    by_id = {row["user_id"]: row for row in directory["students"]}
    assert "state_token" in by_id[str(s1.id)]

    # Missing attestation for approve -> 422
    no_attest = await client.post(
        "/api/campus/students/bulk-decision",
        json={"action": "approve", "attestation": False, "items": [{"user_id": str(s1.id), "expected_state": by_id[str(s1.id)]["state_token"]}]},
    )
    assert no_attest.status_code == 422

    # Stale expected_state -> conflicting
    stale = await client.post(
        "/api/campus/students/bulk-decision",
        json={"action": "approve", "attestation": True, "items": [{"user_id": str(s1.id), "expected_state": "stale-token"}]},
    )
    assert stale.status_code == 200, stale.text
    assert len(stale.json()["conflicting"]) == 1

    # Valid approve for s1, incomplete s2 (skipped), out-of-college s_other (failed)
    res = await client.post(
        "/api/campus/students/bulk-decision",
        json={
            "action": "approve",
            "attestation": True,
            "items": [
                {"user_id": str(s1.id), "expected_state": by_id[str(s1.id)]["state_token"]},
                {"user_id": str(s2.id), "expected_state": by_id[str(s2.id)]["state_token"]},
                {"user_id": str(s_other.id), "expected_state": "any"},
            ],
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert len(data["approved"]) == 1
    assert len(data["skipped"]) == 1
    assert len(data["failed"]) == 1

    # Return for correction requires reason
    no_reason = await client.post(
        "/api/campus/students/bulk-decision",
        json={"action": "return_for_correction", "items": [{"user_id": str(s1.id), "expected_state": "x"}]},
    )
    assert no_reason.status_code == 422
