"""Failing-first tests for CR-06 drive-linked and standalone mock tests."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.institution import Institution, StudentMembership, StudentRoster
from app.models.placement_profile import PlacementProfile
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_p0_tpu_workflows import make_faculty


@pytest.mark.asyncio
async def test_mock_test_lifecycle_audience_accept_review_publish_and_scope(client, db_session):
    college_a = await make_college(db_session, status="approved", auto=True)
    college_b = Institution(name="Other College", slug="other-cr06", status="approved")
    db_session.add(college_b)
    await db_session.commit()

    faculty_a = await make_faculty(db_session, college_a, "tpu-a-cr06@example.com")
    faculty_b = await make_faculty(db_session, college_b, "tpu-b-cr06@example.com")
    s1 = await make_user(db_session, "s1-cr06@aurora.edu.in")
    s2 = await make_user(db_session, "s2-cr06@aurora.edu.in")
    s_other = await make_user(db_session, "so-cr06@other.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(user_id=s1.id, institution_id=college_a.id, institutional_email=s1.email, roll_number="M1", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s2.id, institution_id=college_a.id, institutional_email=s2.email, roll_number="M2", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s_other.id, institution_id=college_b.id, institutional_email=s_other.email, roll_number="MO", consent_at=now, status="approved", otp_attempts=0),
        PlacementProfile(user_id=s1.id, institution_id=college_a.id, degree="B.Tech", branch="CSE", graduation_year=2027, verification={"degree": "verified", "branch": "verified", "graduation_year": "verified"}, wizard_step=8, completed_at=now),
        PlacementProfile(user_id=s2.id, institution_id=college_a.id, degree="B.Tech", branch="ECE", graduation_year=2027, verification={"degree": "verified", "branch": "verified", "graduation_year": "verified"}, wizard_step=8, completed_at=now),
    ])
    await db_session.commit()

    # Wrong role (student) gets 403
    act_as(s1)
    assert (await client.post("/api/campus/mock-tests", json={"title": "Test", "max_score": 100})).status_code == 403

    # Faculty A creates standalone mock test for CSE batch 2027 (draft first)
    act_as(faculty_a)
    created = await client.post("/api/campus/mock-tests", json={
        "title": "CSE Prep Mock",
        "description": "Practice coding and aptitude",
        "instructions": "Bring college ID",
        "mode": "offline",
        "duration_minutes": 60,
        "venue_or_link": "Seminar Hall A",
        "max_score": 100,
        "pass_score": 50,
        "accept_deadline": (now + timedelta(days=3)).isoformat(),
        "audience": {"kind": "cohort", "branches": ["CSE"], "batches": [2027]},
    })
    assert created.status_code == 201, created.text
    test_id = created.json()["id"]

    # Draft is hidden from s1
    act_as(s1)
    assert (await client.get("/api/campus/my/mock-tests")).json() == []

    # Another college's faculty gets 404
    act_as(faculty_b)
    assert (await client.get(f"/api/campus/mock-tests/{test_id}")).status_code == 404

    # Publish
    act_as(faculty_a)
    pub = await client.post(f"/api/campus/mock-tests/{test_id}/publish")
    assert pub.status_code == 200, pub.text
    assert pub.json()["status"] == "published"

    # s2 (ECE) is not in audience; s_other (college B) is not in college A
    act_as(s2)
    assert (await client.get("/api/campus/my/mock-tests")).json() == []
    act_as(s_other)
    assert (await client.post(f"/api/campus/my/mock-tests/{test_id}/accept")).status_code == 404

    # s1 sees published test and double accept makes one row
    act_as(s1)
    mine = (await client.get("/api/campus/my/mock-tests")).json()
    assert len(mine) == 1
    assert (await client.post(f"/api/campus/my/mock-tests/{test_id}/accept")).status_code == 200
    assert (await client.post(f"/api/campus/my/mock-tests/{test_id}/accept")).status_code == 200

    # Faculty reviews s1 as draft: s1 still sees result pending (score hidden)
    act_as(faculty_a)
    participants = (await client.get(f"/api/campus/mock-tests/{test_id}/participants")).json()
    assert len(participants) == 1
    rev = await client.put(f"/api/campus/mock-tests/{test_id}/participants/{s1.id}/review", json={
        "attendance": "attended",
        "score": 82,
        "review": "Strong problem solving",
        "feedback": "Explain time complexity earlier",
        "weak_areas": "Dynamic programming",
        "improvements": "Solve 5 DP problems",
        "publish": False,
    })
    assert rev.status_code == 200, rev.text

    act_as(s1)
    mine_draft = (await client.get("/api/campus/my/mock-tests")).json()[0]
    assert mine_draft["participant"]["result_state"] == "draft"
    assert mine_draft["participant"]["score"] is None

    # Publish all reviewed
    act_as(faculty_a)
    pub_all = await client.post(f"/api/campus/mock-tests/{test_id}/publish-all")
    assert pub_all.status_code == 200, pub_all.text
    assert pub_all.json()["published"] == 1

    # Edit after publish requires correction_reason
    bad_edit = await client.put(f"/api/campus/mock-tests/{test_id}/participants/{s1.id}/review", json={
        "attendance": "attended", "score": 85, "publish": True,
    })
    assert bad_edit.status_code == 422
    ok_edit = await client.put(f"/api/campus/mock-tests/{test_id}/participants/{s1.id}/review", json={
        "attendance": "attended", "score": 85, "publish": True, "correction_reason": "Re-evaluated Q3",
    })
    assert ok_edit.status_code == 200, ok_edit.text

    # Student now sees published score and review
    act_as(s1)
    mine_pub = (await client.get("/api/campus/my/mock-tests")).json()[0]
    assert mine_pub["participant"]["result_state"] == "published"
    assert mine_pub["participant"]["score"] == 85.0


@pytest.mark.asyncio
async def test_mock_test_deadline_bounds_and_bulk_csv_import(client, db_session):
    college = await make_college(db_session, status="approved", auto=True)
    faculty = await make_faculty(db_session, college, "tpu-bulk-cr06@example.com")
    s1 = await make_user(db_session, "s1-bulk-cr06@aurora.edu.in")
    s2 = await make_user(db_session, "s2-bulk-cr06@aurora.edu.in")
    now = datetime.now(timezone.utc)
    db_session.add_all([
        StudentMembership(user_id=s1.id, institution_id=college.id, institutional_email=s1.email, roll_number="B1", consent_at=now, status="approved", otp_attempts=0),
        StudentMembership(user_id=s2.id, institution_id=college.id, institutional_email=s2.email, roll_number="B2", consent_at=now, status="approved", otp_attempts=0),
        PlacementProfile(user_id=s1.id, institution_id=college.id, degree="B.Tech", branch="CSE", graduation_year=2027, wizard_step=8, completed_at=now),
        PlacementProfile(user_id=s2.id, institution_id=college.id, degree="B.Tech", branch="CSE", graduation_year=2027, wizard_step=8, completed_at=now),
    ])
    await db_session.commit()

    # Past deadline blocks accept
    act_as(faculty)
    past = (await client.post("/api/campus/mock-tests", json={
        "title": "Closed Accept", "max_score": 100, "accept_deadline": (now - timedelta(hours=1)).isoformat(),
    })).json()
    await client.post(f"/api/campus/mock-tests/{past['id']}/publish")
    act_as(s1)
    assert (await client.post(f"/api/campus/my/mock-tests/{past['id']}/accept")).status_code == 409

    # Open test + bulk CSV validation
    act_as(faculty)
    open_t = (await client.post("/api/campus/mock-tests", json={"title": "Bulk Mock", "max_score": 50})).json()
    await client.post(f"/api/campus/mock-tests/{open_t['id']}/publish")
    act_as(s1)
    await client.post(f"/api/campus/my/mock-tests/{open_t['id']}/accept")
    act_as(s2)
    await client.post(f"/api/campus/my/mock-tests/{open_t['id']}/accept")

    act_as(faculty)
    # Invalid score > max_score (60 > 50) & absent with score
    bad_csv = "roll_number,attendance,score,review,feedback,weak_areas,improvements\nB1,attended,60,Good,,,\nB2,absent,10,,,,"
    bad_prev = (await client.post(f"/api/campus/mock-tests/{open_t['id']}/results/import", json={"csv_text": bad_csv})).json()
    assert len(bad_prev["errors"]) == 2

    good_csv = "roll_number,attendance,score,review,feedback,weak_areas,improvements\nB1,attended,42,Good,Clear work,Speed,Practice\nB2,absent,,Absent,,,"
    prev = (await client.post(f"/api/campus/mock-tests/{open_t['id']}/results/import", json={"csv_text": good_csv})).json()
    assert len(prev["errors"]) == 0
    done = await client.post(f"/api/campus/mock-tests/{open_t['id']}/results/import", json={"csv_text": good_csv, "preview_token": prev["preview_token"]})
    assert done.status_code == 200, done.text
    assert done.json()["updated"] == 2
