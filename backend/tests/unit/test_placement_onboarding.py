"""Tests for AspirePath placement onboarding and profile improvements."""
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models.institution import StudentMembership, StudentRoster
from app.models.placement_profile import AcademicChangeRequest, PlacementProfile
from app.models.profile import Profile
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_placement_profile import FULL, make_faculty, save

ESSENTIAL_URL = "/api/placement-profile/me/essential"
PROFILE_URL = "/api/placement-profile/me"

ESSENTIAL_DATA = {
    "full_name": "Asha Rao",
    "phone": "+91 98765 43210",
    "degree": "B.Tech",
    "branch": "CSE",
    "graduation_year": 2027,
    "cgpa": 8.4,
    "cgpa_scale": "10",
    "active_backlogs": 0,
}


@pytest.mark.asyncio
async def test_essential_profile_during_pending_college_approval_stays_isolated(client, db_session):
    college = await make_college(db_session, status="approved", auto=False)
    student = await make_user(db_session, "pending-stu@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add(
        StudentMembership(
            user_id=student.id,
            institution_id=college.id,
            institutional_email="pending-stu@aurora.edu.in",
            roll_number="22CS101",
            email_verified_at=now,
            consent_at=now,
            status="pending_approval",
            otp_attempts=0,
        )
    )
    await db_session.commit()

    act_as(student)
    # Initial load shows pending college link and roll number, but NOT approved college access
    initial = (await client.get(PROFILE_URL)).json()
    assert initial["college"] is None
    assert initial["college_link"]["status"] == "pending_approval"
    assert initial["college_link"]["roll_number"] == "22CS101"
    assert initial["profile_status"] == "essential_pending"
    assert initial["essential_complete"] is False

    # Partial draft save is allowed
    draft = await client.put(ESSENTIAL_URL, json={"values": {"phone": "+91 98765 43210"}, "submit": False})
    assert draft.status_code == 200, draft.text
    assert draft.json()["essential_complete"] is False
    assert draft.json()["profile_status"] == "essential_pending"
    assert draft.json()["values"]["phone"] == "+91 98765 43210"

    # Submit with missing required essential fields -> 422
    incomplete = await client.put(ESSENTIAL_URL, json={"values": {"degree": "B.Tech"}, "submit": True})
    assert incomplete.status_code == 422

    # Submit complete essential profile while college link is pending -> 200
    done = await client.put(ESSENTIAL_URL, json={"values": ESSENTIAL_DATA, "submit": True})
    assert done.status_code == 200, done.text
    body = done.json()
    assert body["essential_complete"] is True
    assert body["profile_status"] == "essential_completed"
    assert body["profile_status_label"] == "Essential Profile Completed"
    assert body["advanced_complete"] is False
    # Never automatically marks faculty-verified or copies pending institution_id
    assert body["verification_status"] == "self_reported"
    assert body["college"] is None
    row = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student.id))).scalar_one()
    assert row.institution_id is None

    # Pending membership still CANNOT access drives or mock tests
    drives_res = (await client.get("/api/campus/my/drives")).json()
    assert drives_res["linked"] is False
    assert (await client.get("/api/campus/my/mock-tests")).json() == []


@pytest.mark.asyncio
async def test_prefill_from_roster_and_career_profile_without_overwriting_or_leaking_to_reviewer(client, db_session):
    college = await make_college(db_session, status="approved", auto=False)
    faculty = await make_faculty(db_session, college, "prefill-tpu@example.com")
    student = await make_user(db_session, "prefill@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(
            user_id=student.id,
            institution_id=college.id,
            institutional_email="prefill@aurora.edu.in",
            roll_number="22CS202",
            email_verified_at=now,
            consent_at=now,
            status="approved",
            otp_attempts=0,
        ),
        StudentRoster(
            institution_id=college.id,
            roll_number="22CS202",
            full_name="Prefill Student",
            email="prefill@aurora.edu.in",
            degree="B.Tech",
            branch="CSE",
            graduation_year=2027,
            active=True,
            claimed_user_id=student.id,
        ),
        Profile(user_id=student.id, username="prefill_stu", degree="M.Tech", graduation_year=2028, skills=[]),
    ])
    await db_session.commit()

    act_as(student)
    data = (await client.get(PROFILE_URL)).json()
    # Roster takes precedence over career profile for degree/branch/graduation_year
    assert data["values"]["degree"] == "B.Tech"
    assert data["values"]["branch"] == "CSE"
    assert data["values"]["graduation_year"] == 2027
    assert data["prefilled_from"]["degree"] == "roster"
    assert data["prefilled_from"]["branch"] == "roster"
    assert data["prefilled_from"]["graduation_year"] == "roster"
    assert data["prefilled_from"]["roll_number"] == "college_link"
    assert data["roll_number"] == "22CS202"

    # Faculty review view does NOT pretend unsaved prefill suggestions are saved placement values
    act_as(faculty)
    review_view = (await client.get(f"/api/campus/students/{student.id}/placement-profile")).json()
    assert review_view["values"]["degree"] is None
    assert review_view["college_link"]["status"] == "approved"
    assert review_view["essential_complete"] is False


@pytest.mark.asyncio
async def test_editing_verified_essential_field_creates_change_request(client, db_session):
    college = await make_college(db_session, status="approved", auto=True)
    student = await make_user(db_session, "ver-ess@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(
            user_id=student.id,
            institution_id=college.id,
            institutional_email="ver-ess@aurora.edu.in",
            roll_number="22CS303",
            email_verified_at=now,
            consent_at=now,
            status="approved",
            otp_attempts=0,
        ),
        PlacementProfile(
            user_id=student.id,
            institution_id=college.id,
            phone="+91 98765 00001",
            degree="B.Tech",
            branch="CSE",
            graduation_year=2027,
            cgpa=8.0,
            cgpa_scale="10",
            active_backlogs=0,
            verification={
                "degree": "verified", "branch": "verified", "graduation_year": "verified",
                "cgpa": "verified", "cgpa_scale": "verified", "active_backlogs": "verified",
            },
            wizard_step=5,
        ),
    ])
    await db_session.commit()

    act_as(student)
    res = await client.put(
        ESSENTIAL_URL,
        json={"values": {**ESSENTIAL_DATA, "cgpa": 8.9}, "submit": True, "note": "Sem 6 released"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["requested"] == ["cgpa"]
    assert body["values"]["cgpa"] == 8.0  # verified value stays unchanged
    assert body["verification"]["cgpa"] == "verified"
    assert body["verification_status"] == "verified"
    reqs = (await db_session.execute(select(AcademicChangeRequest).where(AcademicChangeRequest.user_id == student.id))).scalars().all()
    assert len(reqs) == 1 and reqs[0].field == "cgpa"


@pytest.mark.asyncio
async def test_mock_test_requires_essential_not_all_eight_steps(client, db_session):
    college = await make_college(db_session, status="approved", auto=True)
    faculty = await make_faculty(db_session, college, "mock-ess-tpu@example.com")
    s_incomplete = await make_user(db_session, "inc@aurora.edu.in")
    s_essential = await make_user(db_session, "ess@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(user_id=s_incomplete.id, institution_id=college.id, institutional_email=s_incomplete.email, roll_number="E1", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s_essential.id, institution_id=college.id, institutional_email=s_essential.email, roll_number="E2", consent_at=now, status="approved", otp_attempts=0),
        PlacementProfile(
            user_id=s_essential.id, institution_id=college.id, phone="+91 98765 11111", degree="B.Tech",
            branch="CSE", graduation_year=2027, cgpa=7.8, cgpa_scale="10", active_backlogs=0, wizard_step=5,
            completed_at=None,  # Advanced 8 sections NOT completed
        ),
    ])
    await db_session.commit()

    act_as(faculty)
    test = (await client.post("/api/campus/mock-tests", json={"title": "Aptitude Mock", "max_score": 100})).json()
    await client.post(f"/api/campus/mock-tests/{test['id']}/publish")

    # Incomplete essential profile sees test flagged and cannot accept (409)
    act_as(s_incomplete)
    mine_inc = (await client.get("/api/campus/my/mock-tests")).json()
    assert len(mine_inc) == 1
    assert mine_inc[0]["essential_profile_complete"] is False
    assert mine_inc[0]["can_accept"] is False
    assert (await client.post(f"/api/campus/my/mock-tests/{test['id']}/accept")).status_code == 409

    # Essential-only student (without 8 steps) CAN accept and receive published review
    act_as(s_essential)
    mine_ess = (await client.get("/api/campus/my/mock-tests")).json()
    assert mine_ess[0]["essential_profile_complete"] is True
    assert mine_ess[0]["can_accept"] is True
    assert (await client.post(f"/api/campus/my/mock-tests/{test['id']}/accept")).status_code == 200

    act_as(faculty)
    rev = await client.put(
        f"/api/campus/mock-tests/{test['id']}/participants/{s_essential.id}/review",
        json={"attendance": "attended", "score": 76, "review": "Good pace", "feedback": "Practice puzzles", "publish": True},
    )
    assert rev.status_code == 200
    act_as(s_essential)
    after = (await client.get("/api/campus/my/mock-tests")).json()[0]
    assert after["participant"]["result_state"] == "published"
    assert after["participant"]["score"] == 76.0


@pytest.mark.asyncio
async def test_drive_reports_only_missing_requirements_and_tpu_directory_shows_both_statuses(client, db_session):
    college = await make_college(db_session, status="approved", auto=True)
    faculty = await make_faculty(db_session, college, "tpu-dir@example.com")
    student = await make_user(db_session, "dir-ess@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(user_id=student.id, institution_id=college.id, institutional_email=student.email, roll_number="D1", consent_at=now, status="approved", otp_attempts=0),
        PlacementProfile(
            user_id=student.id, institution_id=college.id, phone="+91 98765 22222", degree="B.Tech",
            branch="CSE", graduation_year=2027, cgpa=8.5, cgpa_scale="10", active_backlogs=0,
            verification={"degree": "verified", "branch": "verified", "graduation_year": "verified", "cgpa": "verified", "cgpa_scale": "verified", "active_backlogs": "verified"},
            wizard_step=5, completed_at=None,
        ),
    ])
    await db_session.commit()

    # Drive requires 10th score (missing!) and mandatory skills (missing!)
    act_as(faculty)
    drive = (await client.post("/api/campus/drives", json={
        "title": "Software Engineer",
        "company_name": "Acme",
        "job_type": "Full-time",
        "mandatory_skills": ["Python"],
        "criteria": {
            "degrees": ["B.Tech"], "branches": ["CSE"], "batches": [2027],
            "min_cgpa": 7.0, "cgpa_scale": "10", "min_tenth": 60, "tenth_scale": "percent",
        },
    })).json()
    await client.post(f"/api/campus/drives/{drive['id']}/publish")

    # Student gets needs_review (never assumed eligible!) and exact missing fields only
    act_as(student)
    drives = (await client.get("/api/campus/my/drives")).json()["drives"]
    assert len(drives) == 1
    assert drives[0]["result"] == "needs_review"
    missing_keys = [m["field"] for m in drives[0]["missing_fields"]]
    assert "tenth_score" in missing_keys
    assert "skills" in missing_keys
    assert "cgpa" not in missing_keys  # already present and verified!

    # TPU directory keeps student with incomplete advanced profile visible & shows distinct statuses
    act_as(faculty)
    directory = (await client.get("/api/campus/students", params={"completion": "essential_completed"})).json()
    assert directory["total"] == 1
    row = directory["students"][0]
    assert row["membership_status"] == "approved"
    assert row["essential_complete"] is True
    assert row["advanced_complete"] is False
    assert row["profile_status"] == "essential_completed"
    assert row["profile_status_label"] == "Essential Profile Completed"
    assert row["verification"] == "verified"

    overview = (await client.get("/api/campus/overview")).json()
    assert overview["profiles_essential_completed"] == 1
    assert overview["profiles_full_completed"] == 0


@pytest.mark.asyncio
async def test_approving_essential_profile_does_not_verify_missing_advanced_fields(client, db_session):
    """Item 9: Bulk-approving an Essential Profile must verify ONLY present fields, never missing advanced ones."""
    college = await make_college(db_session, status="approved", auto=True)
    faculty = await make_faculty(db_session, college, "ess-verify-tpu@example.com")
    student = await make_user(db_session, "ess-only-ver@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add(
        StudentMembership(
            user_id=student.id,
            institution_id=college.id,
            institutional_email=student.email,
            roll_number="V901",
            email_verified_at=now,
            consent_at=now,
            status="approved",
            otp_attempts=0,
        )
    )
    await db_session.commit()

    # Student submits ONLY the Essential Profile (10th, 12th, diploma, historical backlogs, gap all missing)
    act_as(student)
    sub = await client.put(ESSENTIAL_URL, json={"values": ESSENTIAL_DATA, "submit": True})
    assert sub.status_code == 200, sub.text
    assert sub.json()["essential_complete"] is True
    assert sub.json()["advanced_complete"] is False
    assert sub.json()["verification_status"] == "self_reported"

    # Faculty creates a drive requiring 10th score + CGPA
    act_as(faculty)
    drive = (await client.post("/api/campus/drives", json={
        "title": "Graduate Trainee",
        "company_name": "VerifyCorp",
        "job_type": "Full-time",
        "criteria": {
            "min_cgpa": 7.0, "cgpa_scale": "10",
            "min_tenth": 60, "tenth_scale": "percent",
            "min_twelfth": 60, "twelfth_scale": "percent",
            "max_historical_backlogs": 0,
            "max_gap_months": 12,
        },
    })).json()
    await client.post(f"/api/campus/drives/{drive['id']}/publish")

    # Faculty bulk-approves the Essential Profile
    directory = (await client.get("/api/campus/students")).json()
    row = next(s for s in directory["students"] if s["user_id"] == str(student.id))
    assert row["essential_complete"] is True
    assert row["advanced_complete"] is False
    bulk = await client.post("/api/campus/students/bulk-decision", json={
        "action": "approve",
        "attestation": True,
        "items": [{"user_id": str(student.id), "expected_state": row["state_token"]}],
    })
    assert bulk.status_code == 200, bulk.text
    assert len(bulk.json()["approved"]) == 1

    # Present essential fields are verified; ALL missing advanced fields MUST remain absent and unverified
    prof = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student.id))).scalar_one()
    ver = prof.verification or {}
    for field in ("degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "active_backlogs"):
        assert ver.get(field) == "verified", f"expected {field} verified"
    for missing_adv in (
        "tenth_score", "tenth_scale", "twelfth_route", "twelfth_score", "twelfth_scale",
        "diploma_score", "diploma_scale", "historical_backlogs", "education_gap_months",
    ):
        assert getattr(prof, missing_adv) is None, f"expected {missing_adv} to remain None"
        assert ver.get(missing_adv) != "verified", f"{missing_adv} must NOT be marked verified!"

    # Drive requiring 10th/12th/historical/gap STILL marks student needs_review (never eligible!)
    act_as(student)
    my_drives = (await client.get("/api/campus/my/drives")).json()["drives"]
    assert len(my_drives) == 1
    assert my_drives[0]["result"] == "needs_review"
    missing_fields = {m["field"] for m in my_drives[0]["missing_fields"]}
    assert {"tenth_score", "twelfth_route", "historical_backlogs", "education_gap_months"}.issubset(missing_fields)
    assert "cgpa" not in missing_fields

    # Student later adds 10th score in Advanced Profile -> MUST start self_reported, NOT verified!
    adv = await client.put("/api/placement-profile/me/steps/3", json={"values": {"tenth_score": 88, "tenth_scale": "percent"}})
    assert adv.status_code == 200, adv.text
    assert adv.json()["verification"]["tenth_score"] == "self_reported"
    assert adv.json()["verification"]["cgpa"] == "verified"
    assert adv.json()["verification_status"] == "partially_verified"


@pytest.mark.asyncio
async def test_full_onboarding_journey_link_profile_faculty_approve_mock_and_drive(client, db_session):
    """Item 7 & 8: End-to-end student journey from unlinked account to college link, pending profile, faculty approval, mock test, and drive shortlisting."""
    college = await make_college(db_session, status="approved", auto=False, domains=(("aurora.edu.in", "shared"),))
    faculty = await make_faculty(db_session, college, "journey-tpu@example.com")
    student = await make_user(db_session, "journey.stu@gmail.com")
    now = datetime.now(timezone.utc)

    # 1. Student links college on shared domain -> pending_email -> verify OTP -> pending_approval
    db_session.add(
        StudentMembership(
            user_id=student.id,
            institution_id=college.id,
            institutional_email="journey.stu@aurora.edu.in",
            roll_number="23AU900",
            email_verified_at=now,
            consent_at=now,
            status="pending_approval",
            otp_attempts=0,
        )
    )
    await db_session.commit()

    # 2. Student completes Essential Profile while college approval is pending
    act_as(student)
    ess = await client.put(ESSENTIAL_URL, json={"values": ESSENTIAL_DATA, "submit": True})
    assert ess.status_code == 200
    assert ess.json()["college_link"]["status"] == "pending_approval"
    assert ess.json()["essential_complete"] is True
    assert ess.json()["verification_status"] == "self_reported"

    # 3. Faculty creates drive + mock test; pending student cannot see either
    act_as(faculty)
    drive = (await client.post("/api/campus/drives", json={
        "title": "Campus SDE", "company_name": "NovaTech", "job_type": "Full-time",
        "criteria": {"degrees": ["B.Tech"], "branches": ["CSE"], "batches": [2027], "min_cgpa": 7.5, "cgpa_scale": "10", "max_active_backlogs": 0},
    })).json()
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    mock = (await client.post("/api/campus/mock-tests", json={"title": "Interview Prep Mock", "max_score": 100})).json()
    await client.post(f"/api/campus/mock-tests/{mock['id']}/publish")

    act_as(student)
    assert (await client.get("/api/campus/my/drives")).json()["linked"] is False
    assert (await client.get("/api/campus/my/mock-tests")).json() == []

    # 4. Faculty approves membership link -> student can now join mock test immediately (without 8 steps!)
    act_as(faculty)
    links = (await client.get("/api/institutions/faculty/student-links", params={"status": "pending_approval"})).json()
    mid = next(i["id"] for i in links["items"] if i["user_id"] == str(student.id))
    dec = await client.post(f"/api/institutions/faculty/student-links/{mid}/decision", json={"action": "approve"})
    assert dec.status_code == 200, dec.text

    act_as(student)
    my_mocks = (await client.get("/api/campus/my/mock-tests")).json()
    assert len(my_mocks) == 1 and my_mocks[0]["can_accept"] is True
    assert (await client.post(f"/api/campus/my/mock-tests/{mock['id']}/accept")).status_code == 200
    # Before faculty verifies academic details, drive is still needs_review (strict verification!)
    my_drives_before = (await client.get("/api/campus/my/drives")).json()["drives"]
    assert my_drives_before[0]["result"] == "needs_review"

    # 5. Faculty verifies essential details + reviews and publishes mock test result
    act_as(faculty)
    ver = await client.post(
        f"/api/campus/students/{student.id}/verify",
        json={"fields": ["degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "active_backlogs"]},
    )
    assert ver.status_code == 200, ver.text
    rev = await client.put(
        f"/api/campus/mock-tests/{mock['id']}/participants/{student.id}/review",
        json={"attendance": "attended", "score": 88, "review": "Strong fundamentals", "feedback": "Good clarity", "weak_areas": "System design", "improvements": "Practice HLD", "publish": True},
    )
    assert rev.status_code == 200, rev.text

    # 6. Student is eligible academically, BUT cannot apply or be shortlisted until Advanced Profile (all 8 sections) is complete
    act_as(student)
    my_drives_ess_only = (await client.get("/api/campus/my/drives")).json()["drives"]
    assert my_drives_ess_only[0]["result"] == "eligible"
    assert my_drives_ess_only[0]["advanced_profile_complete"] is False
    assert my_drives_ess_only[0]["can_apply"] is False
    blocked_interest = await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    assert blocked_interest.status_code == 409
    assert "Advanced Placement Profile" in blocked_interest.json()["detail"]

    # Mock test result is already published and visible with Essential Profile alone!
    published_mock = (await client.get("/api/campus/my/mock-tests")).json()[0]
    assert published_mock["participant"]["result_state"] == "published"
    assert published_mock["participant"]["score"] == 88.0

    # Faculty shortlist also MUST skip an interested student if Advanced Profile is incomplete
    from uuid import UUID
    from app.models.campus_drive import PlacementApplication
    db_session.add(PlacementApplication(drive_id=UUID(drive["id"]), user_id=student.id, status="interested", interest_at=now))
    await db_session.commit()
    act_as(faculty)
    sl_blocked = await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": [str(student.id)]})
    assert sl_blocked.status_code == 200, sl_blocked.text
    assert sl_blocked.json()["shortlisted"] == 0
    assert "Advanced Placement Profile" in sl_blocked.json()["skipped"][0]["reasons"][0]

    # 7. Student finishes Step 8 of Advanced Profile -> shortlisting now succeeds!
    act_as(student)
    adv_done = await client.put("/api/placement-profile/me/steps/8", json={"values": FULL[8]})
    assert adv_done.status_code == 200, adv_done.text
    assert adv_done.json()["completed_at"] is not None

    act_as(faculty)
    sl = await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": [str(student.id)]})
    assert sl.status_code == 200, sl.text
    assert sl.json()["shortlisted"] == 1

