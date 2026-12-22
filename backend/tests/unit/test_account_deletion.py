"""Self-service account deletion with a grace period."""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.account_deletion import AccountDeletionRequest
from app.models.job_application import JobApplication
from app.models.profile import Profile
from app.models.project import Project
from app.models.project_bookmark import ProjectBookmark
from app.models.project_comment import ProjectComment
from app.models.stored_image import StoredImage
from app.models.user import User, UserRole
from app.services.account_deletion import GRACE_PERIOD_DAYS, purge_due_accounts

PASSWORD = "StrongPass123!"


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


async def make_user(db, email, role=UserRole.STUDENT, google_sub=None):
    user = User(
        email=email,
        hashed_password=get_password_hash(PASSWORD),
        full_name="Asha Rao",
        role=role,
        is_active=True,
        is_verified=True,
        google_sub=google_sub,
    )
    db.add(user)
    await db.commit()
    return user


async def login(client, email, password=PASSWORD):
    return await client.post("/api/auth/login", json={"email": email, "password": password})


def bearer(resp):
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def pending(db, user):
    return (await db.execute(
        select(AccountDeletionRequest).where(AccountDeletionRequest.user_id == user.id)
    )).scalar_one_or_none()


@pytest.mark.asyncio
async def test_request_signs_out_everywhere_and_schedules_deletion(client, db_session):
    user = await make_user(db_session, "leave@example.com")
    laptop = await login(client, "leave@example.com")
    phone = await login(client, "leave@example.com")

    resp = await client.post("/api/auth/delete-account", json={"password": PASSWORD}, headers=bearer(laptop))
    assert resp.status_code == 200
    purge_after = datetime.fromisoformat(resp.json()["purge_after"])
    expected = datetime.now(timezone.utc) + timedelta(days=GRACE_PERIOD_DAYS)
    assert abs((purge_after - expected).total_seconds()) < 60

    assert (await client.get("/api/auth/me", headers=bearer(laptop))).status_code == 401
    assert (await client.get("/api/auth/me", headers=bearer(phone))).status_code == 401
    assert await pending(db_session, user) is not None


@pytest.mark.asyncio
async def test_wrong_password_does_not_schedule(client, db_session):
    user = await make_user(db_session, "oops@example.com")
    session = await login(client, "oops@example.com")

    resp = await client.post("/api/auth/delete-account", json={"password": "not-it"}, headers=bearer(session))
    assert resp.status_code == 400
    assert await pending(db_session, user) is None
    assert (await client.get("/api/auth/me", headers=bearer(session))).status_code == 200


@pytest.mark.asyncio
async def test_admins_cannot_delete_themselves(client, db_session):
    admin = await make_user(db_session, "boss@example.com", role=UserRole.ADMIN)
    session = await login(client, "boss@example.com")

    resp = await client.post("/api/auth/delete-account", json={"password": PASSWORD}, headers=bearer(session))
    assert resp.status_code == 403
    assert await pending(db_session, admin) is None


@pytest.mark.asyncio
async def test_email_confirmation_only_for_google_accounts(client, db_session):
    google_user = await make_user(db_session, "g@example.com", google_sub="google-123")
    plain_user = await make_user(db_session, "p@example.com")

    g = await login(client, "g@example.com")
    resp = await client.post("/api/auth/delete-account", json={"confirm_email": "G@example.com"}, headers=bearer(g))
    assert resp.status_code == 200
    assert await pending(db_session, google_user) is not None

    p = await login(client, "p@example.com")
    resp = await client.post("/api/auth/delete-account", json={"confirm_email": "p@example.com"}, headers=bearer(p))
    assert resp.status_code == 400
    assert await pending(db_session, plain_user) is None


@pytest.mark.asyncio
async def test_empty_confirmation_is_422(client, db_session):
    await make_user(db_session, "empty@example.com")
    session = await login(client, "empty@example.com")
    resp = await client.post("/api/auth/delete-account", json={}, headers=bearer(session))
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_signing_in_during_grace_period_cancels(client, db_session):
    user = await make_user(db_session, "back@example.com")
    session = await login(client, "back@example.com")
    await client.post("/api/auth/delete-account", json={"password": PASSWORD}, headers=bearer(session))

    again = await login(client, "back@example.com")
    assert again.status_code == 200
    assert again.json()["deletion_cancelled"] is True
    assert await pending(db_session, user) is None

    later = await login(client, "back@example.com")
    assert later.json()["deletion_cancelled"] is False


@pytest.mark.asyncio
async def test_purge_removes_personal_data_and_keeps_shared_work(client, db_session):
    other = await make_user(db_session, "friend@example.com")
    user = await make_user(db_session, "gone@example.com")
    db_session.add(Profile(user_id=user.id, username="asharao"))
    shared = Project(
        owner_id=user.id, title="Team app", slug="team-app", status="Published",
        cover_image_url="/api/projects/images/keep.png",
        contributors=[
            {"name": "Asha Rao", "profile_username": "asharao"},
            {"name": "Ravi", "profile_username": "ravi"},
        ],
    )
    solo = Project(owner_id=user.id, title="Solo", slug="solo", status="Published", contributors=[])
    draft = Project(
        owner_id=user.id, title="Draft", slug="draft", status="Draft",
        contributors=[{"name": "Ravi", "profile_username": "ravi"}],
    )
    others_project = Project(owner_id=other.id, title="Friend", slug="friend", status="Published", bookmarks_count=1)
    db_session.add_all([shared, solo, draft, others_project])
    await db_session.flush()
    db_session.add_all([
        ProjectComment(project_id=others_project.id, user_id=user.id, body="Nice work"),
        ProjectBookmark(project_id=others_project.id, user_id=user.id),
        JobApplication(user_id=user.id, company_name="Acme", position_title="Intern", notes="salary 4 LPA"),
        StoredImage(storage_key="keep.png", owner_id=user.id, filename="a.png", media_type="image/png", content=b"1"),
        StoredImage(storage_key="avatar.png", owner_id=user.id, filename="b.png", media_type="image/png", content=b"2"),
    ])
    await db_session.commit()

    session = await login(client, "gone@example.com")
    await client.post("/api/auth/delete-account", json={"password": PASSWORD}, headers=bearer(session))

    user_id = user.id
    assert await purge_due_accounts(db_session) == 0
    later = datetime.now(timezone.utc) + timedelta(days=GRACE_PERIOD_DAYS + 1)
    assert await purge_due_accounts(db_session, now=later) == 1
    db_session.expire_all()

    gone = (await db_session.execute(select(User).where(User.id == user_id))).scalar_one()
    assert gone.full_name == "Deleted user"
    assert gone.email.startswith("deleted-")
    assert gone.is_active is False
    assert (await db_session.execute(select(Profile).where(Profile.user_id == user_id))).scalar_one_or_none() is None
    assert (await db_session.execute(select(AccountDeletionRequest))).scalar_one_or_none() is None

    slugs = set((await db_session.execute(select(Project.slug))).scalars().all())
    assert slugs == {"team-app", "friend"}
    kept = (await db_session.execute(select(Project).where(Project.slug == "team-app"))).scalar_one()
    assert kept.contributors == [{"name": "Ravi", "profile_username": "ravi"}]

    keys = set((await db_session.execute(select(StoredImage.storage_key))).scalars().all())
    assert keys == {"keep.png"}

    assert (await db_session.execute(select(ProjectComment))).scalar_one().user_id == user_id
    assert (await db_session.execute(select(ProjectBookmark))).scalar_one_or_none() is None
    friend = (await db_session.execute(select(Project).where(Project.slug == "friend"))).scalar_one()
    assert friend.bookmarks_count == 0
    application = (await db_session.execute(select(JobApplication))).scalar_one()
    assert application.notes is None

    assert (await login(client, "gone@example.com")).status_code == 401


@pytest.mark.asyncio
async def test_anonymize_removes_mock_test_participant(db_session):
    from app.models.institution import Institution
    from app.models.mock_test import MockTest, MockTestParticipant
    from app.services.account_deletion import anonymize_user

    student = await make_user(db_session, "mockgone@example.com")
    college = Institution(name="Mock College", slug="mock-college-del", status="approved")
    db_session.add(college)
    await db_session.flush()
    test_row = MockTest(institution_id=college.id, title="Mock 1", status="published")
    db_session.add(test_row)
    await db_session.flush()
    db_session.add(MockTestParticipant(test_id=test_row.id, user_id=student.id, status="accepted", score=80.0))
    await db_session.commit()

    await anonymize_user(db_session, student)
    await db_session.commit()
    assert (await db_session.execute(select(MockTestParticipant).where(MockTestParticipant.user_id == student.id))).scalar_one_or_none() is None
