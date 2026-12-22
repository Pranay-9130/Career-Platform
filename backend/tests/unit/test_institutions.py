"""AspirePath 2.0 P1: colleges, domains, student links and faculty requests."""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user, get_current_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.institution import MembershipEvent, FacultyMembership, Institution, InstitutionDomain, StudentMembership
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.services import institutions as links
from app.services.account_deletion import anonymize_user
from app.services.email_service import EmailService


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def make_user(db, email, role=UserRole.STUDENT):
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Test Person",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user
    app.dependency_overrides[get_current_user] = lambda: user


async def make_college(db, status="approved", auto=False, domains=(("aurora.edu.in", "student"),)):
    college = Institution(name="Aurora University", slug=f"aurora-{status}-{auto}", status=status, auto_link_enabled=auto)
    db.add(college)
    await db.flush()
    for domain, kind in domains:
        db.add(InstitutionDomain(institution_id=college.id, domain=domain, kind=kind))
    await db.commit()
    return college


def link_body(college, email="ravi@aurora.edu.in", roll="21AU001", consent=True):
    return {"institution_id": str(college.id), "college_email": email, "roll_number": roll, "consent": consent}


async def link_and_verify(client, user, college, email="ravi@aurora.edu.in", roll="21AU001"):
    act_as(user)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email, roll))
    assert res.status_code == 202, res.text
    code = EmailService.get_last_dev_otp(email)
    res = await client.post("/api/institutions/me/student/verify", json={"code": code})
    assert res.status_code == 200, res.text
    return res.json()


# ------------------------------------------------------------------ admin setup

@pytest.mark.asyncio
async def test_admin_adds_college_and_domains(client, db_session):
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    act_as(admin)
    res = await client.post("/api/admin/institutions", json={"name": "Aurora University", "status": "approved"})
    assert res.status_code == 201, res.text
    college = res.json()
    assert college["slug"] == "aurora-university"
    assert college["auto_link_enabled"] is False  # safe default

    res = await client.post(f"/api/admin/institutions/{college['id']}/domains", json={"domain": "@Aurora.edu.in"})
    assert res.status_code == 201
    assert res.json()["domains"] == [{"id": res.json()["domains"][0]["id"], "domain": "aurora.edu.in", "kind": "student"}]

    assert (await client.post(f"/api/admin/institutions/{college['id']}/domains", json={"domain": "aurora.edu.in"})).status_code == 409
    assert (await client.post(f"/api/admin/institutions/{college['id']}/domains", json={"domain": "gmail.com"})).status_code == 422
    assert (await client.post(f"/api/admin/institutions/{college['id']}/domains", json={"domain": "not a domain"})).status_code == 422

    logged = (await db_session.execute(select(AdminAuditLog.action))).scalars().all()
    assert "POST /api/admin/institutions" in logged


@pytest.mark.asyncio
async def test_students_cannot_use_admin_college_routes(client, db_session):
    student = await make_user(db_session, "s@example.com")
    act_as(student)
    assert (await client.get("/api/admin/institutions")).status_code == 403
    assert (await client.post("/api/admin/institutions", json={"name": "Fake College"})).status_code == 403


@pytest.mark.asyncio
async def test_only_approved_colleges_are_listed(client, db_session):
    await make_college(db_session, status="approved")
    await make_college(db_session, status="draft", domains=(("draft.edu", "student"),))
    student = await make_user(db_session, "s@example.com")
    act_as(student)
    names = [c["slug"] for c in (await client.get("/api/institutions")).json()]
    assert names == ["aurora-approved-False"]


# ------------------------------------------------------------------ student link

@pytest.mark.asyncio
async def test_shared_student_link_needs_code_then_escalated_review(client, db_session):
    college = await make_college(db_session, domains=(("aurora.edu.in", "shared"),))
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)

    link = await link_and_verify(client, student, college)
    assert link["status"] == "pending_approval"
    assert link["roll_number"] == "21AU001"

    act_as(admin)
    waiting = (await client.get("/api/admin/institutions/students?status=pending_approval")).json()
    assert waiting["total"] == 1 and waiting["items"][0]["user_email"] == "ravi@example.com"

    res = await client.post(f"/api/admin/institutions/students/{link['id']}/decision", json={"action": "approve"})
    assert res.status_code == 200 and res.json()["status"] == "approved"

    note = (await db_session.execute(select(Notification).where(Notification.user_id == student.id))).scalar_one()
    assert "approved" in note.title

    act_as(student)
    me = (await client.get("/api/institutions/me")).json()
    assert me["student"]["status"] == "approved"
    assert me["student"]["institution_name"] == "Aurora University"
    # An approved link cannot be replaced from the student side.
    assert (await client.post("/api/institutions/me/student", json=link_body(college, roll="21AU002"))).status_code == 409


@pytest.mark.asyncio
async def test_link_rules(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    assert (await client.post("/api/institutions/me/student", json=link_body(college, consent=False))).status_code == 422
    assert (await client.post("/api/institutions/me/student", json=link_body(college, email="ravi@gmail.com"))).status_code == 400
    draft = await make_college(db_session, status="draft", domains=(("draft.edu", "student"),))
    assert (await client.post("/api/institutions/me/student", json=link_body(draft, email="r@draft.edu"))).status_code == 404

    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    act_as(admin)
    assert (await client.post("/api/institutions/me/student", json=link_body(college))).status_code == 403


@pytest.mark.asyncio
async def test_college_email_cannot_be_another_login(client, db_session):
    college = await make_college(db_session)
    await make_user(db_session, "ravi@aurora.edu.in")
    other = await make_user(db_session, "someone@example.com")
    act_as(other)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    assert res.status_code == 409


@pytest.mark.asyncio
async def test_own_login_email_can_be_the_college_email(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@aurora.edu.in")
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    # A verified sign-up already proved this trusted student inbox; no second code or approval.
    assert res.status_code == 202 and res.json()["status"] == "approved"


@pytest.mark.asyncio
async def test_wrong_codes_are_counted_and_capped(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    assert (await client.post("/api/institutions/me/student", json=link_body(college))).status_code == 202
    right = EmailService.get_last_dev_otp("ravi@aurora.edu.in")
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(5):
        assert (await client.post("/api/institutions/me/student/verify", json={"code": wrong})).status_code == 400
    assert (await client.post("/api/institutions/me/student/verify", json={"code": right})).status_code == 429


@pytest.mark.asyncio
async def test_expired_code_is_refused_and_resend_waits(client, db_session):
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    await client.post("/api/institutions/me/student", json=link_body(college))
    assert (await client.post("/api/institutions/me/student/resend")).status_code == 429

    row = (await db_session.execute(select(StudentMembership))).scalar_one()
    row.otp_expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    row.otp_sent_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    await db_session.commit()
    code = EmailService.get_last_dev_otp("ravi@aurora.edu.in")
    assert (await client.post("/api/institutions/me/student/verify", json={"code": code})).status_code == 400
    assert (await client.post("/api/institutions/me/student/resend")).status_code == 202
    code = EmailService.get_last_dev_otp("ravi@aurora.edu.in")
    assert (await client.post("/api/institutions/me/student/verify", json={"code": code})).status_code == 200


@pytest.mark.asyncio
async def test_claimed_email_and_roll_number_are_protected(client, db_session):
    college = await make_college(db_session)
    first = await make_user(db_session, "first@example.com")
    second = await make_user(db_session, "second@example.com")
    await link_and_verify(client, first, college)

    act_as(second)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email="other@aurora.edu.in"))
    assert res.status_code == 409 and "roll number" in res.json()["detail"]
    res = await client.post("/api/institutions/me/student", json=link_body(college, roll="21AU999"))
    assert res.status_code == 409 and "email" in res.json()["detail"]


@pytest.mark.asyncio
async def test_auto_link_only_for_student_domains(client, db_session):
    college = await make_college(db_session, auto=False, domains=(("aurora.edu.in", "student"), ("aurora.ac.in", "shared")))
    a = await make_user(db_session, "a@example.com")
    b = await make_user(db_session, "b@example.com")
    assert (await link_and_verify(client, a, college))["status"] == "approved"
    assert (await link_and_verify(client, b, college, email="b@aurora.ac.in", roll="21AU002"))["status"] == "pending_approval"


@pytest.mark.asyncio
async def test_reject_needs_reason_and_student_can_fix_and_resend(client, db_session):
    college = await make_college(db_session, domains=(("aurora.edu.in", "shared"),))
    student = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    link = await link_and_verify(client, student, college)

    act_as(admin)
    url = f"/api/admin/institutions/students/{link['id']}/decision"
    assert (await client.post(url, json={"action": "reject"})).status_code == 422
    assert (await client.post(url, json={"action": "revoke", "reason": "x"})).status_code == 409
    res = await client.post(url, json={"action": "reject", "reason": "Roll number does not match our list."})
    assert res.status_code == 200 and res.json()["status"] == "rejected"

    act_as(student)
    me = (await client.get("/api/institutions/me")).json()
    assert me["student"]["reason"] == "Roll number does not match our list."
    again = await link_and_verify(client, student, college, roll="21AU010")
    assert again["status"] == "pending_approval" and again["id"] == link["id"]


# ------------------------------------------------------------------ faculty

@pytest.mark.asyncio
async def test_faculty_domain_never_grants_access_without_admin(client, db_session):
    college = await make_college(db_session, auto=True, domains=(("aurora.edu.in", "student"), ("staff.aurora.edu.in", "faculty")))
    teacher = await make_user(db_session, "teacher@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    act_as(teacher)
    body = {"institution_id": str(college.id), "college_email": "t@staff.aurora.edu.in", "designation": "Placement officer"}
    # A student domain cannot be used for faculty.
    assert (await client.post("/api/institutions/me/faculty", json={**body, "college_email": "t@aurora.edu.in"})).status_code == 400
    res = await client.post("/api/institutions/me/faculty", json=body)
    assert res.status_code == 202, res.text
    request_id = res.json()["id"]
    code = EmailService.get_last_dev_otp("t@staff.aurora.edu.in")
    res = await client.post(f"/api/institutions/me/faculty/{request_id}/verify", json={"code": code})
    assert res.json()["status"] == "pending_approval"
    assert await links.approved_faculty_institution_ids(db_session, teacher) == []

    act_as(admin)
    res = await client.post(f"/api/admin/institutions/faculty/{request_id}/decision", json={"action": "approve"})
    assert res.status_code == 200
    assert await links.approved_faculty_institution_ids(db_session, teacher) == [college.id]

    res = await client.post(f"/api/admin/institutions/faculty/{request_id}/decision",
                            json={"action": "revoke", "reason": "Left the college."})
    assert res.json()["status"] == "revoked"
    assert await links.approved_faculty_institution_ids(db_session, teacher) == []


@pytest.mark.asyncio
async def test_faculty_rights_end_when_college_is_disabled(client, db_session):
    college = await make_college(db_session, domains=(("staff.aurora.edu.in", "faculty"),))
    teacher = await make_user(db_session, "teacher@example.com")
    db_session.add(FacultyMembership(user_id=teacher.id, institution_id=college.id, institutional_email="t@staff.aurora.edu.in",
                                     designation="HoD", proof_note="", status="approved", otp_attempts=0))
    await db_session.commit()
    assert await links.approved_faculty_institution_ids(db_session, teacher) == [college.id]
    college.status = "disabled"
    await db_session.commit()
    assert await links.approved_faculty_institution_ids(db_session, teacher) == []


@pytest.mark.asyncio
async def test_people_cannot_verify_someone_elses_faculty_request(client, db_session):
    college = await make_college(db_session, domains=(("staff.aurora.edu.in", "faculty"),))
    teacher = await make_user(db_session, "teacher@example.com")
    other = await make_user(db_session, "other@example.com")
    act_as(teacher)
    res = await client.post("/api/institutions/me/faculty", json={
        "institution_id": str(college.id), "college_email": "t@staff.aurora.edu.in", "designation": "HoD"})
    code = EmailService.get_last_dev_otp("t@staff.aurora.edu.in")
    act_as(other)
    res = await client.post(f"/api/institutions/me/faculty/{res.json()['id']}/verify", json={"code": code})
    assert res.status_code == 404


# ------------------------------------------------------------------ deletion

@pytest.mark.asyncio
async def test_account_deletion_removes_college_links(client, db_session):
    college = await make_college(db_session, domains=(("aurora.edu.in", "shared"),))
    student = await make_user(db_session, "ravi@example.com")
    await link_and_verify(client, student, college)
    db_session.add(FacultyMembership(user_id=student.id, institution_id=college.id, institutional_email="x@aurora.edu.in",
                                     designation="TA", proof_note="", status="pending_approval", otp_attempts=0))
    await db_session.commit()
    await anonymize_user(db_session, student)
    await db_session.commit()
    assert (await db_session.execute(select(StudentMembership))).first() is None
    assert (await db_session.execute(select(FacultyMembership))).first() is None


@pytest.mark.asyncio
async def test_student_email_on_a_college_subdomain_is_accepted(client, db_session):
    college = await make_college(db_session, domains=(("aurora.edu.in", "shared"),))
    student = await make_user(db_session, "sub@example.com")
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email="ravi@student.aurora.edu.in"))
    assert res.status_code == 202, res.text
    # A look-alike domain is not a subdomain.
    other = await make_user(db_session, "fake@example.com")
    act_as(other)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email="ravi@notaurora.edu.in", roll="21AU009"))
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_wrong_domain_error_names_the_accepted_domains(client, db_session):
    college = await make_college(db_session, domains=(("aurora.edu.in", "student"), ("staff.aurora.edu.in", "faculty")))
    student = await make_user(db_session, "named@example.com")
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college, email="ravi@gmail.com"))
    assert res.status_code == 400
    assert "@aurora.edu.in" in res.json()["detail"] and "staff.aurora" not in res.json()["detail"]

    bare = await make_college(db_session, status="approved", auto=True, domains=())
    res = await client.post("/api/institutions/me/student", json=link_body(bare, email="ravi@aurora.edu.in"))
    assert res.status_code == 400
    assert "no student email domain" in res.json()["detail"]


@pytest.mark.asyncio
async def test_roster_preview_exact_claim_and_policy(client, db_session):
    admin = await make_user(db_session, "roster-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "junior@example.com")
    outsider = await make_user(db_session, "outsider@example.com")
    college = await make_college(db_session)
    act_as(admin)
    response = await client.patch(f"/api/admin/institutions/{college.id}", json={"roster_enabled": True, "manual_enabled": True})
    assert response.status_code == 200, response.text
    path = f"/api/institutions/{college.id}/roster/import"
    text = "full_name,roll_number,email,degree,branch,section,graduation_year\nJunior,roll001,junior@example.com,B.Tech,CSE,A,2028"
    preview = await client.post(path, json={"csv_text": text})
    assert preview.status_code == 200, preview.text
    assert preview.json()["changes"][0]["kind"] == "new"
    confirmed = await client.post(path, json={"csv_text": text, "preview_token": preview.json()["preview_token"]})
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["counts"]["new"] == 1
    act_as(outsider)
    assert (await client.get(f"/api/institutions/{college.id}/roster")).status_code == 403
    body = {"institution_id": str(college.id), "roll_number": "roll001", "verification_route": "roster", "consent": True}
    assert (await client.post("/api/institutions/me/student", json=body)).status_code == 409
    act_as(student)
    response = await client.post("/api/institutions/me/student", json=body)
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "approved"
    assert response.json()["verification_route"] == "roster"
    from app.models.placement_profile import PlacementProfile
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student.id))).scalar_one()
    assert profile.branch == "CSE" and profile.graduation_year == 2028 and not profile.verification
    student.is_verified = False
    await db_session.commit()
    act_as(admin)
    assert (await client.patch(f"/api/admin/institutions/{college.id}", json={"roster_enabled": False})).status_code == 200
    act_as(student)
    assert (await client.get("/api/institutions/me")).json()["student"]["status"] == "approved"


@pytest.mark.asyncio
async def test_manual_route_and_import_duplicates(client, db_session):
    admin = await make_user(db_session, "manual-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "manual-student@example.com")
    college = await make_college(db_session)
    act_as(admin)
    assert (await client.patch(f"/api/admin/institutions/{college.id}", json={"institutional_otp_enabled": False, "manual_enabled": True, "roster_enabled": True})).status_code == 200
    body = {"institution_id": str(college.id), "roll_number": "NEWROLL", "consent": True, "verification_route": "manual"}
    act_as(student)
    response = await client.post("/api/institutions/me/student", json=body)
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "pending_approval"
    act_as(admin)
    path = f"/api/institutions/{college.id}/roster/import"
    text = "full_name,roll_number,email\nStudent,NEWROLL,manual-student@example.com\nDuplicate,NEWROLL,other@example.com"
    preview = (await client.post(path, json={"csv_text": text})).json()
    assert len(preview["errors"]) == 1
    assert (await client.post(path, json={"csv_text": text, "preview_token": preview["preview_token"]})).status_code == 409
    text = text.splitlines()[0] + "\n" + text.splitlines()[1]
    preview = (await client.post(path, json={"csv_text": text})).json()
    done = await client.post(path, json={"csv_text": text, "preview_token": preview["preview_token"]})
    assert done.status_code == 200, done.text
    assert done.json()["counts"]["linked"] == 1
    act_as(student)
    assert (await client.get("/api/institutions/me")).json()["student"]["status"] == "approved"


async def open_routes(client, admin, college):
    act_as(admin)
    res = await client.patch(f"/api/admin/institutions/{college.id}", json={"roster_enabled": True, "manual_enabled": True})
    assert res.status_code == 200, res.text


async def import_roster(client, college, text):
    path = f"/api/institutions/{college.id}/roster/import"
    preview = (await client.post(path, json={"csv_text": text})).json()
    done = await client.post(path, json={"csv_text": text, "preview_token": preview["preview_token"]})
    assert done.status_code == 200, done.text
    return done.json()["counts"]


@pytest.mark.asyncio
async def test_password_student_proves_login_email_then_joins_from_roster(client, db_session):
    """A password account starts unverified, so the roster route must send its own code."""
    admin = await make_user(db_session, "code-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "junior.code@example.com")
    student.is_verified = False
    await db_session.commit()
    college = await make_college(db_session)
    await open_routes(client, admin, college)
    await import_roster(client, college, "full_name,roll_number,email,degree,branch,graduation_year\n"
                        "Junior,R1,junior.code@example.com,Bachelor of Technology,cse,2028")
    act_as(student)
    body = {"institution_id": str(college.id), "roll_number": "r1", "verification_route": "roster", "consent": True}
    res = await client.post("/api/institutions/me/student", json=body)
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "pending_email"
    res = await client.post("/api/institutions/me/student/verify",
                            json={"code": EmailService.get_last_dev_otp("junior.code@example.com")})
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "approved"
    assert (await db_session.get(User, student.id)).is_verified is True
    from app.models.placement_profile import PlacementProfile
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student.id))).scalar_one()
    from app.services.academic_names import standard_branch, standard_degree
    assert profile.degree == standard_degree("B.Tech")
    assert profile.branch == standard_branch("Computer Science and Engineering")


@pytest.mark.asyncio
async def test_unknown_roll_is_refused_only_after_the_email_code(client, db_session):
    admin = await make_user(db_session, "probe-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "probe@example.com")
    student.is_verified = False
    await db_session.commit()
    college = await make_college(db_session)
    await open_routes(client, admin, college)
    act_as(student)
    body = {"institution_id": str(college.id), "roll_number": "NOPE", "verification_route": "roster", "consent": True}
    assert (await client.post("/api/institutions/me/student", json=body)).json()["status"] == "pending_email"
    code = EmailService.get_last_dev_otp("probe@example.com")
    res = await client.post("/api/institutions/me/student/verify", json={"code": code})
    assert res.status_code == 409
    assert (await client.get("/api/institutions/me")).json()["student"]["status"] == "rejected"
    # The email stays verified, so manual review needs no second code.
    res = await client.post("/api/institutions/me/student", json={**body, "verification_route": "manual"})
    assert res.json()["status"] == "pending_approval"


@pytest.mark.asyncio
async def test_reimport_keeps_missing_columns_and_skips_linked_corrections(client, db_session):
    admin = await make_user(db_session, "again-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "linked@example.com")
    college = await make_college(db_session)
    await open_routes(client, admin, college)
    head = "full_name,roll_number,email,branch\n"
    await import_roster(client, college, head + "Linked,L1,linked@example.com,CSE\nOther,O1,other@example.com,ECE")
    act_as(student)
    body = {"institution_id": str(college.id), "roll_number": "L1", "verification_route": "roster", "consent": True}
    assert (await client.post("/api/institutions/me/student", json=body)).json()["status"] == "approved"
    act_as(admin)
    counts = await import_roster(client, college, head + "Linked,L1,linked@example.com,MECH\nOther,O1,other@example.com,CIVIL")
    assert counts["review"] == 1 and counts["changed"] == 1
    # A file without the branch column leaves the saved branch alone.
    await import_roster(client, college, "full_name,roll_number,email\nOther Name,O1,other@example.com")
    rows = {r["roll_number"]: r for r in (await client.get(f"/api/institutions/{college.id}/roster")).json()}
    assert rows["L1"]["branch"] == "CSE"
    assert rows["O1"]["branch"] == "CIVIL" and rows["O1"]["full_name"] == "Other Name"
    found = (await client.get(f"/api/institutions/{college.id}/roster", params={"q": "other@example"})).json()
    assert [r["roll_number"] for r in found] == ["O1"]


@pytest.mark.asyncio
async def test_roster_edit_marks_changed_linked_academic_field_self_reported(client, db_session):
    admin = await make_user(db_session, "edit-admin@example.com", UserRole.ADMIN)
    student = await make_user(db_session, "edited@example.com")
    college = await make_college(db_session)
    await open_routes(client, admin, college)
    await import_roster(client, college, "full_name,roll_number,email,degree,branch,graduation_year\n"
                        "Edited,E1,edited@example.com,B.Tech,CSE,2027")
    act_as(student)
    body = {"institution_id": str(college.id), "roll_number": "E1", "verification_route": "roster", "consent": True}
    assert (await client.post("/api/institutions/me/student", json=body)).json()["status"] == "approved"
    from app.models.placement_profile import PlacementProfile
    profile = (await db_session.execute(select(PlacementProfile).where(PlacementProfile.user_id == student.id))).scalar_one()
    profile.verification = {"degree": "verified", "branch": "verified", "graduation_year": "verified"}
    await db_session.commit()

    act_as(admin)
    record = (await client.get(f"/api/institutions/{college.id}/roster", params={"q": "E1"})).json()[0]
    res = await client.patch(f"/api/institutions/{college.id}/roster/{record['id']}", json={
        "full_name": "Edited",
        "email": "edited@example.com",
        "roll_number": "E1",
        "active": True,
        "degree": "B.Tech",
        "branch": "ECE",
        "graduation_year": 2027,
        "review_reason": "Corrected branch from registrar sheet",
    })
    assert res.status_code == 200, res.text
    await db_session.refresh(profile)
    assert profile.verification["branch"] == "self_reported"
    assert profile.verification["degree"] == "verified"
    assert profile.verification["graduation_year"] == "verified"


@pytest.mark.asyncio
async def test_verified_legacy_pending_student_reopens_college_without_admin(client, db_session):
    college = await make_college(db_session, auto=False)
    student = await make_user(db_session, "returning@example.com")
    now = datetime.now(timezone.utc)
    row = StudentMembership(user_id=student.id, institution_id=college.id, institutional_email="returning@aurora.edu.in",
        roll_number="RETURN-1", verification_route="institutional", email_verified_at=now, consent_at=now,
        status="pending_approval", otp_attempts=0)
    db_session.add(row)
    await db_session.commit()
    act_as(student)
    for _ in range(2):
        response = await client.get("/api/institutions/me")
        assert response.status_code == 200, response.text
        assert response.json()["student"]["status"] == "approved"
    events = (await db_session.execute(select(MembershipEvent).where(
        MembershipEvent.membership_id == row.id, MembershipEvent.event == "auto_approved"))).scalars().all()
    assert len(events) == 1


@pytest.mark.asyncio
async def test_institutional_otp_student_only_domain_auto_links_without_old_toggle(client, db_session):
    college = await make_college(db_session, auto=False)
    student = await make_user(db_session, "student@example.com")
    result = await link_and_verify(client, student, college)
    assert result["status"] == "approved"
    assert result["email_verified_at"] is not None


@pytest.mark.asyncio
async def test_manual_route_with_existing_verified_roster_match_links_directly(client, db_session):
    from app.models.institution import StudentRoster
    college = await make_college(db_session)
    college.roster_enabled = True
    college.manual_enabled = True
    student = await make_user(db_session, "matched@example.com")
    db_session.add(StudentRoster(institution_id=college.id, roll_number="MATCH-1", full_name="Matched Student",
        email=student.email, active=True))
    await db_session.commit()
    act_as(student)
    response = await client.post("/api/institutions/me/student", json={"institution_id": str(college.id),
        "roll_number": "MATCH-1", "verification_route": "manual", "consent": True})
    assert response.status_code == 202, response.text
    assert response.json()["status"] == "approved"
    assert response.json()["verification_route"] == "roster"
