"""Project marketplace: listings, review, free claims, private downloads."""
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.api.dependencies.auth import get_current_active_user, get_optional_current_user
from app.core.database import Base, get_db
from app.core.security import get_password_hash
from app.models.admin_tools import AdminAuditLog
from app.models.marketplace import MarketplaceListing, MarketplaceOrder
from app.models.profile import Profile
from app.models.project import Project
from app.models.stored_archive import StoredArchive
from app.models.user import User, UserRole
from app.services import marketplace as market
from app.services.account_deletion import anonymize_user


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
    user = User(
        email=email,
        hashed_password=get_password_hash("StrongPass123!"),
        full_name=email.split("@")[0].title(),
        role=role,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.flush()
    db.add(Profile(user_id=user.id, username=email.split("@")[0].replace(".", "")))
    await db.commit()
    return user


async def make_project(db, owner, slug="weather-app", status="Published", with_zip=True):
    key = f"zips/{slug}.zip" if with_zip else None
    if with_zip:
        db.add(StoredArchive(storage_key=key, owner_id=owner.id, content=b"PK\x05\x06" + b"\x00" * 18))
    project = Project(owner_id=owner.id, title=slug.replace("-", " ").title(), slug=slug, status=status,
                      zip_storage_key=key, zip_file_size_bytes=22 if with_zip else 0)
    db.add(project)
    await db.commit()
    return project


def act_as(user):
    app.dependency_overrides[get_current_active_user] = lambda: user
    app.dependency_overrides[get_optional_current_user] = lambda: user


def anonymous():
    app.dependency_overrides.pop(get_current_active_user, None)
    app.dependency_overrides[get_optional_current_user] = lambda: None


LISTING = {
    "listing_type": "paid",
    "price_paise": 4900,
    "category": "Web",
    "license": "MIT",
    "setup_instructions": "npm install, then npm start",
    "ownership_confirmed": True,
}


async def listed(client, db, seller, admin, body=None, slug="weather-app"):
    project = await make_project(db, seller, slug=slug)
    act_as(seller)
    res = await client.put(f"/api/marketplace/listings/{project.id}", json=body or LISTING)
    assert res.status_code == 200, res.text
    listing_id = res.json()["id"]
    act_as(admin)
    res = await client.post(f"/api/admin/marketplace/{listing_id}/review", json={"action": "approve"})
    assert res.status_code == 200, res.text
    return project, listing_id


# ---------------------------------------------------------------- listing rules

@pytest.mark.asyncio
async def test_price_below_minimum_and_missing_ownership_are_refused(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    project = await make_project(db_session, seller)
    act_as(seller)
    url = f"/api/marketplace/listings/{project.id}"
    res = await client.put(url, json={**LISTING, "price_paise": 1000})
    assert res.status_code == 422
    assert "Rs 19" in res.json()["detail"]
    assert (await client.put(url, json={**LISTING, "ownership_confirmed": False})).status_code == 422
    assert (await client.put(url, json={**LISTING, "license": "WTFPL"})).status_code == 422
    assert (await client.put(url, json={**LISTING, "price_paise": None})).status_code == 422
    assert (await client.put(url, json={**LISTING, "price_paise": 1_000_000})).status_code == 422


@pytest.mark.asyncio
async def test_listing_needs_own_published_project_with_zip(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    other = await make_user(db_session, "other@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    no_zip = await make_project(db_session, seller, slug="no-zip", with_zip=False)
    draft = await make_project(db_session, seller, slug="draft", status="Submitted")
    act_as(seller)
    assert (await client.put(f"/api/marketplace/listings/{no_zip.id}", json=LISTING)).status_code == 422
    assert (await client.put(f"/api/marketplace/listings/{draft.id}", json=LISTING)).status_code == 422
    act_as(other)
    assert (await client.put(f"/api/marketplace/listings/{draft.id}", json=LISTING)).status_code == 404
    admin_project = await make_project(db_session, admin, slug="admin-project")
    act_as(admin)
    assert (await client.put(f"/api/marketplace/listings/{admin_project.id}", json=LISTING)).status_code == 403


@pytest.mark.asyncio
async def test_listing_is_hidden_until_approved_and_review_is_logged(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project = await make_project(db_session, seller)
    act_as(seller)
    res = await client.put(f"/api/marketplace/listings/{project.id}", json=LISTING)
    assert res.json()["status"] == "in_review"
    listing_id = res.json()["id"]

    anonymous()
    assert (await client.get("/api/marketplace")).json()["total"] == 0
    assert (await client.get(f"/api/marketplace/{project.id}")).status_code == 404

    act_as(admin)
    queue = (await client.get("/api/admin/marketplace/queue")).json()
    assert [item["id"] for item in queue["items"]] == [listing_id]
    res = await client.post(f"/api/admin/marketplace/{listing_id}/review", json={"action": "request_changes"})
    assert res.status_code == 422
    res = await client.post(f"/api/admin/marketplace/{listing_id}/review", json={"action": "approve"})
    assert res.json()["status"] == "live"
    assert (await client.post(f"/api/admin/marketplace/{listing_id}/review", json={"action": "approve"})).status_code == 409

    anonymous()
    page = (await client.get("/api/marketplace", params={"category": "Web"})).json()
    assert page["total"] == 1
    assert page["items"][0]["price_paise"] == 4900
    assert "zip_storage_key" not in page["items"][0]
    assert (await client.get("/api/marketplace", params={"category": "IoT"})).json()["total"] == 0
    assert (await client.get("/api/marketplace", params={"max_price_paise": 1900})).json()["total"] == 0

    actions = (await db_session.execute(select(AdminAuditLog.action))).scalars().all()
    assert "POST /api/admin/marketplace/{listing_id}/review" in actions


@pytest.mark.asyncio
async def test_editing_a_live_listing_or_its_zip_sends_it_back_to_review(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project, listing_id = await listed(client, db_session, seller, admin)
    act_as(seller)
    res = await client.put(f"/api/marketplace/listings/{project.id}", json={**LISTING, "price_paise": 9900})
    assert res.json()["status"] == "in_review"

    listing = (await db_session.execute(select(MarketplaceListing))).scalar_one()
    listing.status = "live"
    await db_session.commit()
    await market.send_live_listing_back_to_review(db_session, project.id)
    assert listing.status == "in_review"


# ---------------------------------------------------------------- claims and downloads

@pytest.mark.asyncio
async def test_free_claim_is_idempotent_and_paid_buy_waits_for_payments(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    buyer = await make_user(db_session, "buyer@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    free_project, _ = await listed(client, db_session, seller, admin,
                                   body={**LISTING, "listing_type": "free", "price_paise": None})
    paid_project, _ = await listed(client, db_session, seller, admin, slug="paid-app")

    act_as(buyer)
    first = await client.post(f"/api/marketplace/{free_project.id}/claim")
    second = await client.post(f"/api/marketplace/{free_project.id}/claim")
    assert first.status_code == 200
    assert first.json()["order_id"] == second.json()["order_id"]
    assert first.json()["status"] == "free_claimed"
    assert (await client.post(f"/api/marketplace/{paid_project.id}/claim")).status_code == 409
    assert (await client.post(f"/api/marketplace/{paid_project.id}/buy")).status_code == 503

    library = (await client.get("/api/marketplace/library")).json()
    assert [item["listing"]["project_id"] for item in library] == [str(free_project.id)]

    act_as(seller)
    mine = (await client.get("/api/marketplace/listings/my")).json()
    counts = {item["project_id"]: item["order_count"] for item in mine}
    assert counts == {str(free_project.id): 1, str(paid_project.id): 0}


@pytest.mark.asyncio
async def test_download_link_needs_an_order_and_tokens_cannot_be_tampered(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    buyer = await make_user(db_session, "buyer@example.com")
    stranger = await make_user(db_session, "stranger@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project, _ = await listed(client, db_session, seller, admin,
                              body={**LISTING, "listing_type": "free", "price_paise": None})

    act_as(stranger)
    assert (await client.post(f"/api/marketplace/{project.id}/download-link")).status_code == 403

    act_as(buyer)
    await client.post(f"/api/marketplace/{project.id}/claim")
    link = (await client.post(f"/api/marketplace/{project.id}/download-link")).json()["url"]
    anonymous()
    res = await client.get(link)
    assert res.status_code == 200
    assert res.headers["content-disposition"].startswith("attachment")
    order = (await db_session.execute(select(MarketplaceOrder))).scalar_one()
    await db_session.refresh(order)
    assert order.download_count == 1

    token = link.rsplit("/", 1)[1]
    tampered = token[:-2] + ("AA" if not token.endswith("AA") else "BB")
    assert (await client.get(f"/api/marketplace/download/{tampered}")).status_code == 403
    stranger_token = market.make_download_token(stranger.id, order.listing_id)
    assert (await client.get(f"/api/marketplace/download/{stranger_token}")).status_code == 403


def test_download_token_expires():
    import uuid

    user_id, listing_id = uuid.uuid4(), uuid.uuid4()
    token = market.make_download_token(user_id, listing_id, now=1000)
    assert market.read_download_token(token, now=1000 + market.DOWNLOAD_LINK_SECONDS - 1) == (user_id, listing_id)
    assert market.read_download_token(token, now=1000 + market.DOWNLOAD_LINK_SECONDS + 1) is None
    assert market.read_download_token("not.a.token") is None


@pytest.mark.asyncio
async def test_listed_project_files_are_not_public_on_the_project_page(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    stranger = await make_user(db_session, "stranger@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project, _ = await listed(client, db_session, seller, admin)

    act_as(stranger)
    assert (await client.get(f"/api/projects/{project.slug}/download")).status_code == 403
    assert (await client.get(f"/api/projects/{project.slug}")).json()["zip_download_url"] is None

    act_as(seller)
    assert (await client.get(f"/api/projects/{project.slug}/download")).status_code == 200
    await client.delete(f"/api/marketplace/listings/{project.id}")
    act_as(stranger)
    assert (await client.get(f"/api/projects/{project.slug}/download")).status_code == 403


@pytest.mark.asyncio
async def test_price_change_after_order_keeps_the_order_amount(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    buyer = await make_user(db_session, "buyer@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project, listing_id = await listed(client, db_session, seller, admin)
    db_session.add(MarketplaceOrder(buyer_id=buyer.id, listing_id=listing_id_uuid(listing_id), project_id=project.id,
                                    seller_id=seller.id, amount_paise=4900, status="paid"))
    await db_session.commit()
    act_as(seller)
    await client.put(f"/api/marketplace/listings/{project.id}", json={**LISTING, "price_paise": 19900})
    order = (await db_session.execute(select(MarketplaceOrder))).scalar_one()
    assert order.amount_paise == 4900


def listing_id_uuid(value):
    import uuid

    return uuid.UUID(value)


# ---------------------------------------------------------------- admin settings and account deletion

@pytest.mark.asyncio
async def test_admin_can_change_minimum_price(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    act_as(admin)
    res = await client.put("/api/admin/marketplace/settings", json={"min_price_paise": 9900})
    assert res.json()["min_price_paise"] == 9900
    assert (await client.put("/api/admin/marketplace/settings", json={"min_price_paise": 9_999_999})).status_code == 422
    act_as(seller)
    assert (await client.get("/api/marketplace/settings")).json()["min_price_paise"] == 9900
    assert (await client.put("/api/admin/marketplace/settings", json={"enabled": False})).status_code == 403
    project = await make_project(db_session, seller)
    assert (await client.put(f"/api/marketplace/listings/{project.id}", json=LISTING)).status_code == 422


@pytest.mark.asyncio
async def test_seller_deletion_delists_but_buyers_keep_their_copy(client, db_session):
    seller = await make_user(db_session, "seller@example.com")
    buyer = await make_user(db_session, "buyer@example.com")
    admin = await make_user(db_session, "admin@example.com", role=UserRole.ADMIN)
    project, _ = await listed(client, db_session, seller, admin,
                              body={**LISTING, "listing_type": "free", "price_paise": None})
    act_as(buyer)
    await client.post(f"/api/marketplace/{project.id}/claim")

    await anonymize_user(db_session, seller)
    await db_session.commit()

    listing = (await db_session.execute(select(MarketplaceListing))).scalar_one()
    await db_session.refresh(listing)
    assert listing.status == "delisted"
    kept = (await db_session.execute(select(Project).where(Project.id == project.id))).scalar_one()
    await db_session.refresh(kept)
    assert kept.status == "Removed"
    assert (await db_session.execute(select(StoredArchive))).scalars().first() is not None

    act_as(buyer)
    link = (await client.post(f"/api/marketplace/{project.id}/download-link")).json()["url"]
    assert (await client.get(link)).status_code == 200
