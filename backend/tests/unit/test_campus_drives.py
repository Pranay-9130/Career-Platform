"""AspirePath 2.0 P3: campus drives, screening, shortlist, export and scope."""
import pytest
from sqlalchemy import select

from app.models.admin_tools import AdminAuditLog
from app.models.campus_drive import EligibilityResult, PlacementApplication
from app.models.institution import Institution, StudentMembership
from app.models.job import Job
from app.models.placement_profile import PlacementProfile
from app.models.user import UserRole
from app.services.account_deletion import anonymize_user
from tests.unit.test_institutions import (  # noqa: F401 (fixtures)
    act_as,
    client,
    db_session,
    make_college,
    make_user,
)
from tests.unit.test_placement_profile import link_student, make_faculty

VERIFIED_FIELDS = ("graduation_year", "branch", "cgpa", "cgpa_scale", "active_backlogs")
RULES = {"batches": [2027], "branches": ["CSE", "IT"], "min_cgpa": 7.0, "cgpa_scale": "10", "max_active_backlogs": 0}


async def student_with(db, college, email, roll, verified=True, **values):
    user = await make_user(db, email)
    await link_student(db, user, college, roll)
    base = {"graduation_year": 2027, "branch": "CSE", "cgpa": 8.0, "cgpa_scale": "10", "active_backlogs": 0}
    base.update(values)
    from datetime import datetime, timezone
    verification = {f: "verified" for f in VERIFIED_FIELDS} if verified else {}
    db.add(PlacementProfile(user_id=user.id, institution_id=college.id, preferences={}, verification=verification,
                            wizard_step=8, completed_at=datetime.now(timezone.utc), **base))
    await db.commit()
    return user


async def new_drive(client, **extra):
    body = {"title": "Graduate engineer", "company_name": "Acme", "criteria": RULES, **extra}
    res = await client.post("/api/campus/drives", json=body)
    assert res.status_code == 201, res.text
    return res.json()


@pytest.fixture
async def setup(db_session):
    college = await make_college(db_session)
    teacher = await make_faculty(db_session, college)
    good = await student_with(db_session, college, "good@example.com", "21AU001")
    low = await student_with(db_session, college, "low@example.com", "21AU002", branch="IT", cgpa=6.9)
    unknown = await student_with(db_session, college, "unknown@example.com", "21AU003", active_backlogs=None)
    return {"college": college, "teacher": teacher, "good": good, "low": low, "unknown": unknown}


@pytest.mark.asyncio
async def test_preview_publish_and_lists(client, db_session, setup):
    act_as(setup["teacher"])
    res = await client.post("/api/campus/drives/preview", json={"criteria": RULES})
    assert res.json()["counts"] == {"eligible": 1, "ineligible": 1, "needs_review": 1}
    drive = await new_drive(client)
    assert drive["status"] == "draft" and drive["criteria_version"] == 1
    assert "Branch CSE or IT" in drive["summary"]
    res = await client.post(f"/api/campus/drives/{drive['id']}/publish")
    assert res.status_code == 200 and res.json()["counts"]["eligible"] == 1
    data = (await client.get(f"/api/campus/drives/{drive['id']}/students?list=ineligible")).json()
    assert [s["roll_number"] for s in data["students"]] == ["21AU002"]
    assert data["students"][0]["reasons"] == ["CGPA 6.9 out of 10 is below 7 out of 10"]
    review = (await client.get(f"/api/campus/drives/{drive['id']}/students?list=needs_review")).json()
    assert review["students"][0]["reasons"] == ["Active backlogs missing"]


@pytest.mark.asyncio
async def test_campus_drive_never_shows_in_public_jobs(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    db_session.add(Job(title="Public role", company_name="Open Co"))
    await db_session.commit()
    jobs = (await client.get("/api/jobs?include_facets=false")).json()
    titles = [j["title"] for j in jobs["items"]] if "items" in jobs else [j["title"] for j in jobs["jobs"]]
    assert titles == ["Public role"]


@pytest.mark.asyncio
async def test_student_interest_needs_eligible_and_verified(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")

    act_as(setup["good"])
    mine = (await client.get("/api/campus/my/drives")).json()
    assert mine["linked"] is True and mine["drives"][0]["result"] == "eligible"
    assert mine["drives"][0]["can_apply"] is True
    res = await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    assert res.status_code == 200 and res.json()["application"] == "interested"
    assert (await client.post(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 409

    act_as(setup["low"])
    res = await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    assert res.status_code == 409 and "below 7" in res.json()["detail"]
    mine = (await client.get("/api/campus/my/drives")).json()
    assert mine["drives"][0]["can_apply"] is False

    act_as(setup["unknown"])
    assert (await client.post(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 409


@pytest.mark.asyncio
async def test_drafts_and_other_colleges_are_hidden_from_students(client, db_session, setup):
    act_as(setup["teacher"])
    draft = await new_drive(client)
    other = await make_college(db_session, status="approved", auto=True, domains=(("other.edu", "student"),))
    outsider = await student_with(db_session, other, "out@example.com", "99X001")
    act_as(setup["good"])
    assert (await client.get("/api/campus/my/drives")).json()["drives"] == []
    assert (await client.post(f"/api/campus/my/drives/{draft['id']}/interest")).status_code == 404
    act_as(setup["teacher"])
    await client.post(f"/api/campus/drives/{draft['id']}/publish")
    act_as(outsider)
    assert (await client.get("/api/campus/my/drives")).json()["drives"] == []
    assert (await client.post(f"/api/campus/my/drives/{draft['id']}/interest")).status_code == 404
    unlinked = await make_user(db_session, "nolink@example.com")
    act_as(unlinked)
    assert (await client.get("/api/campus/my/drives")).json() == {"linked": False, "college": None, "drives": []}


@pytest.mark.asyncio
async def test_faculty_of_another_college_gets_404(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    other = await make_college(db_session, status="approved", auto=True, domains=(("other.edu", "student"),))
    stranger = await make_faculty(db_session, other, "s@staff.other.edu")
    act_as(stranger)
    for method, path in (
        ("get", f"/api/campus/drives/{drive['id']}"),
        ("get", f"/api/campus/drives/{drive['id']}/students"),
        ("get", f"/api/campus/drives/{drive['id']}/export"),
        ("post", f"/api/campus/drives/{drive['id']}/publish"),
    ):
        assert (await getattr(client, method)(path)).status_code == 404, path
    assert (await client.get("/api/campus/drives")).json() == []
    res = await client.get(f"/api/campus/students?institution_id={setup['college'].id}")
    assert res.status_code == 404
    act_as(setup["good"])  # a student with no faculty link
    assert (await client.get("/api/campus/overview")).status_code == 403
    assert (await client.post("/api/campus/drives", json={"title": "x", "company_name": "y"})).status_code == 403


@pytest.mark.asyncio
async def test_criteria_change_makes_a_new_version_and_flags_interest(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    act_as(setup["teacher"])
    res = await client.put(f"/api/campus/drives/{drive['id']}", json={
        "title": "Graduate engineer", "company_name": "Acme", "criteria": {**RULES, "min_cgpa": 8.5},
    })
    assert res.json()["criteria_version"] == 2
    assert res.json()["counts"]["flagged"] == 1
    rows = (await db_session.execute(select(EligibilityResult).where(EligibilityResult.user_id == setup["good"].id))).scalars().all()
    assert sorted(r.criteria_version for r in rows) == [1, 2]
    interested = (await client.get(f"/api/campus/drives/{drive['id']}/students?list=interested")).json()["students"]
    assert interested[0]["flagged"] is True and "below 8.5" in interested[0]["review_note"]
    # Same rules again: no new version.
    res = await client.put(f"/api/campus/drives/{drive['id']}", json={
        "title": "Graduate engineer", "company_name": "Acme", "criteria": {**RULES, "min_cgpa": 8.5},
    })
    assert res.json()["criteria_version"] == 2


@pytest.mark.asyncio
async def test_shortlist_rechecks_and_outcome(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    # The student's CGPA drops after interest: shortlist must skip them.
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == setup["good"].id))).scalar_one()
    profile.cgpa = 6.0
    await db_session.commit()
    act_as(setup["teacher"])
    ids = [str(setup["good"].id), str(setup["low"].id)]
    raw = await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": ids})
    assert raw.status_code == 200, raw.text
    res = raw.json()
    assert res["shortlisted"] == 0
    reasons = {str(s["user_id"]): s["reasons"] for s in res["skipped"]}
    assert "below 7" in reasons[str(setup["good"].id)][0]
    assert reasons[str(setup["low"].id)] == ["Has not shown interest"]
    profile.cgpa = 8.0
    await db_session.commit()
    res = (await client.post(f"/api/campus/drives/{drive['id']}/shortlist", json={"user_ids": ids[:1]})).json()
    assert res["shortlisted"] == 1
    res = await client.put(f"/api/campus/drives/{drive['id']}/outcome", json={"user_id": ids[0], "outcome": "selected"})
    assert res.json()["outcome"] == "selected"
    bad = await client.put(f"/api/campus/drives/{drive['id']}/outcome", json={"user_id": ids[1], "outcome": "selected"})
    assert bad.status_code == 409
    act_as(setup["good"])
    mine = (await client.get("/api/campus/my/drives")).json()["drives"][0]
    assert mine["application"] == "shortlisted" and mine["outcome"] == "selected"
    assert (await client.delete(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 409


@pytest.mark.asyncio
async def test_revoked_student_drops_out_of_lists(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    membership = (await db_session.execute(select(StudentMembership).where(StudentMembership.user_id == setup["good"].id))).scalar_one()
    membership.status = "revoked"
    await db_session.commit()
    data = (await client.get(f"/api/campus/drives/{drive['id']}/students?list=eligible")).json()
    assert data["students"] == [] and data["drive"]["counts"]["students"] == 2
    act_as(setup["good"])
    assert (await client.get("/api/campus/my/drives")).json()["linked"] is False


@pytest.mark.asyncio
async def test_export_is_logged_without_student_details(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    res = await client.get(f"/api/campus/drives/{drive['id']}/export?list=all")
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/csv")
    text = res.content.decode("utf-8-sig")
    assert text.splitlines()[0].startswith("Name,Roll number,Email")
    assert "21AU002" in text and len(text.splitlines()) == 4
    log = (await db_session.execute(select(AdminAuditLog))).scalars().all()
    assert len(log) == 1 and log[0].details == {"list": "all", "rows": 3, "selected": False}
    assert "21AU" not in str(log[0].details)


@pytest.mark.asyncio
async def test_export_escapes_formulas(client, db_session, setup):
    setup["good"].full_name = "=HYPERLINK(\"x\")"
    await db_session.commit()
    act_as(setup["teacher"])
    drive = await new_drive(client)
    text = (await client.get(f"/api/campus/drives/{drive['id']}/export?list=all")).content.decode("utf-8-sig")
    assert "'=HYPERLINK" in text


@pytest.mark.asyncio
@pytest.mark.parametrize("criteria", [
    {"min_cgpa": 11, "cgpa_scale": "10"},
    {"min_cgpa": 7, "cgpa_scale": "7"},
    {"batches": [1990]},
    {"max_active_backlogs": -1},
    {"branches": "CSE"},
])
async def test_bad_criteria_are_rejected(client, db_session, setup, criteria):
    act_as(setup["teacher"])
    res = await client.post("/api/campus/drives", json={"title": "x", "company_name": "y", "criteria": criteria})
    assert res.status_code == 422, criteria


@pytest.mark.asyncio
async def test_closed_drive_cannot_be_edited_or_joined(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    assert (await client.post(f"/api/campus/drives/{drive['id']}/close")).json()["status"] == "closed"
    res = await client.put(f"/api/campus/drives/{drive['id']}", json={"title": "x", "company_name": "y"})
    assert res.status_code == 409
    act_as(setup["good"])
    assert (await client.post(f"/api/campus/my/drives/{drive['id']}/interest")).status_code == 409
    assert (await client.get("/api/campus/my/drives")).json()["drives"][0]["can_apply"] is False


@pytest.mark.asyncio
async def test_directory_filters_and_overview(client, db_session, setup):
    act_as(setup["teacher"])
    data = (await client.get("/api/campus/students?search=21au00")).json()
    assert data["total"] == 3 and data["branches"] == ["CSE", "IT"] and data["batches"] == [2027]
    assert (await client.get("/api/campus/students?branch=IT")).json()["total"] == 1
    assert (await client.get("/api/campus/students?verification=verified")).json()["total"] == 3
    overview = (await client.get("/api/campus/overview")).json()
    assert overview["students"] == 3 and overview["drives"]["draft"] == 0


@pytest.mark.asyncio
async def test_admin_sees_every_college_and_must_choose_one(client, db_session, setup):
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    res = await client.post("/api/campus/drives", json={"title": "x", "company_name": "y"})
    assert res.status_code == 422
    res = await client.post("/api/campus/drives", json={
        "title": "x", "company_name": "y", "institution_id": str(setup["college"].id),
    })
    assert res.status_code == 201
    assert (await client.get("/api/campus/my/drives")).status_code == 403


@pytest.mark.asyncio
async def test_account_deletion_removes_campus_rows(client, db_session, setup):
    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")
    act_as(setup["good"])
    await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    await anonymize_user(db_session, setup["good"])
    await db_session.commit()
    for model in (EligibilityResult, PlacementApplication):
        rows = (await db_session.execute(select(model).where(model.user_id == setup["good"].id))).scalars().all()
        assert rows == [], model


@pytest.mark.asyncio
async def test_a_second_interest_click_that_loses_the_race_gets_409_not_500(client, db_session, setup, monkeypatch):
    from sqlalchemy.exc import IntegrityError

    act_as(setup["teacher"])
    drive = await new_drive(client)
    await client.post(f"/api/campus/drives/{drive['id']}/publish")

    # The other click inserted the same row between our check and our commit.
    real_commit = db_session.commit
    calls = {"n": 0}

    async def racing_commit():
        calls["n"] += 1
        if calls["n"] == 1:
            raise IntegrityError("INSERT", {}, Exception("uq_placement_applications_drive_user"))
        return await real_commit()

    act_as(setup["good"])
    monkeypatch.setattr(db_session, "commit", racing_commit)
    res = await client.post(f"/api/campus/my/drives/{drive['id']}/interest")
    assert res.status_code == 409
    assert "already" in res.json()["detail"]
