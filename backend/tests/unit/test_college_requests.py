"""Colleges asking to join: email code, admin review, and the college plus first staff member on approval."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user, get_current_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.institution import CollegeRequest, FacultyMembership, Institution, InstitutionDomain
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
    user = User(email=email, hashed_password=get_password_hash("StrongPass123!"), full_name="Meera Rao",
                role=role, is_active=True, is_verified=True)
    db.add(user)
    await db.commit()
    return user


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user
    app.dependency_overrides[get_current_user] = lambda: user


def body(**over):
    data = {
        "college_name": "Nova Institute of Technology", "city": "Hyderabad", "state": "Telangana",
        "website": "https://nova.edu.in", "domains": ["nova.edu.in", "@Staff.Nova.edu.in"],
        "official_email": "tpo@nova.edu.in", "designation": "Training and Placement Officer",
        "phone": "9000000000", "student_count": 2400, "grading_scale": "10", "note": "Pilot for 2027 batch",
    }
    data.update(over)
    return data


async def submit_and_verify(client, user, **over):
    act_as(user)
    res = await client.post("/api/institutions/requests", json=body(**over))
    assert res.status_code == 202, res.text
    row = res.json()
    assert row["status"] == "pending_email"
    code = EmailService.get_last_dev_otp(row["official_email"])
    res = await client.post(f"/api/institutions/requests/{row['id']}/verify", json={"code": code})
    assert res.status_code == 200, res.text
    return res.json()


@pytest.mark.asyncio
async def test_request_needs_code_then_admin_approval_creates_college_and_staff(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    row = await submit_and_verify(client, officer)
    assert row["status"] == "pending_approval"
    assert row["domains"] == ["nova.edu.in", "staff.nova.edu.in"]

    # Nothing exists before an admin decides.
    assert (await db_session.execute(select(Institution))).scalars().all() == []

    act_as(admin)
    waiting = (await client.get("/api/admin/institutions/requests")).json()
    assert waiting["total"] == 1 and waiting["items"][0]["user_email"] == "meera@example.com"

    res = await client.post(f"/api/admin/institutions/requests/{row['id']}/decision", json={"action": "approve"})
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "approved"

    college = (await db_session.execute(select(Institution))).scalar_one()
    assert college.name == "Nova Institute of Technology" and college.status == "approved"
    assert college.auto_link_enabled is False and college.grading_scale == "10"
    kinds = {d.domain: d.kind for d in (await db_session.execute(select(InstitutionDomain))).scalars()}
    assert kinds == {"nova.edu.in": "shared", "staff.nova.edu.in": "shared"}
    staff = (await db_session.execute(select(FacultyMembership))).scalar_one()
    assert staff.user_id == officer.id and staff.status == "approved"
    assert await links.approved_faculty_institution_ids(db_session, officer) == [college.id]
    note = (await db_session.execute(select(Notification).where(Notification.user_id == officer.id))).scalar_one()
    assert note.link_url == "/placement"

    act_as(officer)
    mine = (await client.get("/api/institutions/requests/me")).json()
    assert mine["status"] == "approved" and mine["institution_id"] == str(college.id)


@pytest.mark.asyncio
async def test_admin_can_fix_the_name_and_reject_needs_reason(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    other = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    first = await submit_and_verify(client, officer)
    second = await submit_and_verify(client, other, domains=["vega.ac.in"], official_email="hod@vega.ac.in",
                                     college_name="Vega College")

    act_as(admin)
    url = f"/api/admin/institutions/requests/{second['id']}/decision"
    assert (await client.post(url, json={"action": "reject"})).status_code == 422
    res = await client.post(url, json={"action": "reject", "reason": "Please use the principal's office email."})
    assert res.status_code == 200 and res.json()["status"] == "rejected"
    assert (await client.post(url, json={"action": "approve"})).status_code == 409

    res = await client.post(
        f"/api/admin/institutions/requests/{first['id']}/decision",
        json={"action": "approve", "college_name": "Nova Institute of Technology, Hyderabad"},
    )
    assert res.status_code == 200
    assert (await db_session.execute(select(Institution.name))).scalar_one() == "Nova Institute of Technology, Hyderabad"


@pytest.mark.asyncio
async def test_email_must_match_a_listed_domain_and_no_personal_domains(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    act_as(officer)
    res = await client.post("/api/institutions/requests", json=body(official_email="tpo@other.edu.in"))
    assert res.status_code == 422
    res = await client.post("/api/institutions/requests", json=body(domains=["gmail.com"], official_email="x@gmail.com"))
    assert res.status_code == 422
    res = await client.post("/api/institutions/requests", json=body(website="nova.edu.in"))
    assert res.status_code == 422
    assert (await db_session.execute(select(CollegeRequest))).scalars().all() == []


@pytest.mark.asyncio
async def test_domains_of_existing_colleges_and_open_requests_cannot_be_claimed(client, db_session):
    college = Institution(name="Aurora University", slug="aurora", status="approved")
    db_session.add(college)
    await db_session.flush()
    db_session.add(InstitutionDomain(institution_id=college.id, domain="aurora.edu.in", kind="student"))
    await db_session.commit()
    officer = await make_user(db_session, "meera@example.com")
    other = await make_user(db_session, "ravi@example.com")

    act_as(officer)
    res = await client.post("/api/institutions/requests", json=body(domains=["aurora.edu.in"], official_email="tpo@aurora.edu.in"))
    assert res.status_code == 409 and "My college" in res.json()["detail"]

    await submit_and_verify(client, officer)
    act_as(officer)
    assert (await client.post("/api/institutions/requests", json=body(domains=["x.edu"], official_email="a@x.edu"))).status_code == 409
    act_as(other)
    res = await client.post("/api/institutions/requests", json=body(official_email="dean@nova.edu.in"))
    assert res.status_code == 409


@pytest.mark.asyncio
async def test_wrong_code_counts_and_requester_can_cancel(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    act_as(officer)
    row = (await client.post("/api/institutions/requests", json=body())).json()
    res = await client.post(f"/api/institutions/requests/{row['id']}/verify", json={"code": "000000"})
    assert res.status_code == 400
    res = await client.delete(f"/api/institutions/requests/{row['id']}")
    assert res.status_code == 200 and res.json()["status"] == "cancelled"
    # A cancelled request frees the domains for a new one.
    assert (await client.post("/api/institutions/requests", json=body())).status_code == 202


@pytest.mark.asyncio
async def test_other_people_and_students_cannot_touch_requests(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    stranger = await make_user(db_session, "ravi@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    row = await submit_and_verify(client, officer)

    act_as(stranger)
    assert (await client.delete(f"/api/institutions/requests/{row['id']}")).status_code == 404
    assert (await client.get("/api/admin/institutions/requests")).status_code == 403
    assert (await client.post(f"/api/admin/institutions/requests/{row['id']}/decision", json={"action": "approve"})).status_code == 403
    act_as(admin)
    assert (await client.post("/api/institutions/requests", json=body(domains=["y.edu"], official_email="a@y.edu"))).status_code == 400


@pytest.mark.asyncio
async def test_account_deletion_removes_college_requests(client, db_session):
    officer = await make_user(db_session, "meera@example.com")
    await submit_and_verify(client, officer)
    await anonymize_user(db_session, officer)
    assert (await db_session.execute(select(CollegeRequest))).scalars().all() == []


@pytest.mark.asyncio
async def test_a_request_another_admin_just_decided_is_not_approved_twice(client, db_session):
    from fastapi import HTTPException
    from sqlalchemy import update
    from app.services import college_requests as requests_service

    officer = await make_user(db_session, "meera@example.com")
    admin = await make_user(db_session, "admin@example.com", UserRole.ADMIN)
    row = await submit_and_verify(client, officer)
    stale = await db_session.get(CollegeRequest, __import__("uuid").UUID(row["id"]))

    # Another admin's approval lands after this admin loaded the request.
    await db_session.execute(
        update(CollegeRequest).where(CollegeRequest.id == stale.id).values(status="approved")
        .execution_options(synchronize_session=False)
    )
    assert stale.status == "pending_approval"

    with pytest.raises(HTTPException) as caught:
        await requests_service.decide(db_session, stale, "approve", None, admin)
    assert caught.value.status_code == 409
    assert (await db_session.execute(select(Institution))).scalars().all() == []
