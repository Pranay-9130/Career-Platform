"""Project marketplace: free and paid listings, admin review, claims and private downloads."""
from datetime import datetime, timezone
from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user, get_optional_current_user, require_role
from app.api.routes.projects import stream_archive
from app.core.database import get_db
from app.models.marketplace import ACCESS_ORDER_STATUSES, MarketplaceListing, MarketplaceOrder
from app.models.project import Project
from app.models.user import User, UserRole
from app.services import marketplace as market
from app.services.admin_audit import audit_admin_writes

router = APIRouter(prefix="/marketplace", tags=["Marketplace"])
admin_router = APIRouter(
    prefix="/admin/marketplace",
    tags=["Admin Marketplace"],
    dependencies=[Depends(require_role(UserRole.ADMIN)), Depends(audit_admin_writes, scope="function")],
)


# ------------------------------------------------------------------ schemas

class MarketplaceConfig(BaseModel):
    min_price_paise: int
    max_price_paise: int
    enabled: bool
    payments_ready: bool
    categories: List[str]
    licenses: List[str]


class SettingsUpdate(BaseModel):
    min_price_paise: Optional[int] = Field(None, ge=100, le=10_000_000)
    max_price_paise: Optional[int] = Field(None, ge=100, le=10_000_000)
    commission_percent: Optional[int] = Field(None, ge=0, le=50)
    enabled: Optional[bool] = None


class ListingInput(BaseModel):
    listing_type: Literal["free", "paid"]
    price_paise: Optional[int] = Field(None, ge=0)
    category: str = Field(..., max_length=40)
    license: str = Field(..., max_length=40)
    setup_instructions: str = Field("", max_length=5000)
    ownership_confirmed: bool


class ListingRead(BaseModel):
    id: UUID
    project_id: UUID
    project_title: str
    project_slug: str
    short_description: str = ""
    cover_image_url: Optional[str] = None
    tech_stack: List[str] = []
    seller_id: UUID
    seller_name: Optional[str] = None
    listing_type: str
    price_paise: Optional[int] = None
    currency: str
    category: str
    license: str
    setup_instructions: str = ""
    status: str
    reviewer_notes: Optional[str] = None
    created_at: datetime
    order_count: int = 0
    has_access: bool = False


class ListingPage(BaseModel):
    items: List[ListingRead]
    total: int


class LibraryItem(BaseModel):
    order_id: UUID
    status: str
    amount_paise: int
    currency: str
    created_at: datetime
    listing: ListingRead


class ReviewInput(BaseModel):
    action: Literal["approve", "request_changes", "reject"]
    note: Optional[str] = Field(None, max_length=2000)


# ------------------------------------------------------------------ helpers

def _to_read(listing: MarketplaceListing, project: Project, **extra) -> ListingRead:
    owner = project.owner
    return ListingRead(
        id=listing.id,
        project_id=project.id,
        project_title=project.title,
        project_slug=project.slug,
        short_description=project.short_description or "",
        cover_image_url=project.cover_image_url,
        tech_stack=project.tech_stack or [],
        seller_id=listing.seller_id,
        seller_name=owner.full_name if owner else None,
        listing_type=listing.listing_type,
        price_paise=listing.price_paise,
        currency=listing.currency,
        category=listing.category,
        license=listing.license,
        setup_instructions=listing.setup_instructions or "",
        status=listing.status,
        reviewer_notes=listing.reviewer_notes,
        created_at=listing.created_at,
        **extra,
    )


async def _listing_for_project(db: AsyncSession, project_id: UUID) -> tuple[MarketplaceListing, Project]:
    row = (await db.execute(
        select(MarketplaceListing, Project)
        .join(Project, Project.id == MarketplaceListing.project_id)
        .where(MarketplaceListing.project_id == project_id)
    )).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project is not in the marketplace.")
    return row[0], row[1]


def _is_public(listing: MarketplaceListing, project: Project) -> bool:
    return listing.status == "live" and project.status == "Published"


async def _order_counts(db: AsyncSession, listing_ids: list) -> dict:
    if not listing_ids:
        return {}
    rows = await db.execute(
        select(MarketplaceOrder.listing_id, func.count())
        .where(MarketplaceOrder.listing_id.in_(listing_ids), MarketplaceOrder.status.in_(ACCESS_ORDER_STATUSES))
        .group_by(MarketplaceOrder.listing_id)
    )
    return dict(rows.all())


# ------------------------------------------------------------------ public and buyer routes

@router.get("/settings", response_model=MarketplaceConfig)
async def read_settings(db: AsyncSession = Depends(get_db)):
    config = await market.get_settings(db)
    await db.commit()
    return MarketplaceConfig(
        min_price_paise=config.min_price_paise,
        max_price_paise=config.max_price_paise,
        enabled=config.enabled,
        payments_ready=market.PAYMENT_PROVIDER is not None,
        categories=list(market.CATEGORIES),
        licenses=list(market.LICENSES),
    )


@router.get("", response_model=ListingPage)
async def browse_listings(
    category: Optional[str] = Query(None, max_length=40),
    listing_type: Optional[Literal["free", "paid"]] = None,
    max_price_paise: Optional[int] = Query(None, ge=0),
    q: Optional[str] = Query(None, max_length=100),
    limit: int = Query(24, ge=1, le=60),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    where = [MarketplaceListing.status == "live", Project.status == "Published"]
    if category:
        where.append(MarketplaceListing.category == category)
    if listing_type:
        where.append(MarketplaceListing.listing_type == listing_type)
    if max_price_paise is not None:
        where.append(or_(MarketplaceListing.listing_type == "free", MarketplaceListing.price_paise <= max_price_paise))
    if q and q.strip():
        term = f"%{q.strip().lower()}%"
        where.append(or_(func.lower(Project.title).like(term), func.lower(Project.short_description).like(term)))
    base = select(MarketplaceListing, Project).join(Project, Project.id == MarketplaceListing.project_id).where(*where)
    total = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    rows = (await db.execute(
        base.order_by(MarketplaceListing.live_at.desc(), MarketplaceListing.id).limit(limit).offset(offset)
    )).all()
    return ListingPage(items=[_to_read(listing, project) for listing, project in rows], total=total)


@router.get("/library", response_model=List[LibraryItem])
async def my_library(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    rows = (await db.execute(
        select(MarketplaceOrder, MarketplaceListing, Project)
        .join(MarketplaceListing, MarketplaceListing.id == MarketplaceOrder.listing_id)
        .join(Project, Project.id == MarketplaceOrder.project_id)
        .where(MarketplaceOrder.buyer_id == current_user.id, MarketplaceOrder.status.in_(ACCESS_ORDER_STATUSES))
        .order_by(MarketplaceOrder.created_at.desc())
    )).all()
    return [
        LibraryItem(
            order_id=order.id,
            status=order.status,
            amount_paise=order.amount_paise,
            currency=order.currency,
            created_at=order.created_at,
            listing=_to_read(listing, project, has_access=True),
        )
        for order, listing, project in rows
    ]


@router.get("/listings/my", response_model=List[ListingRead])
async def my_listings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    rows = (await db.execute(
        select(MarketplaceListing, Project)
        .join(Project, Project.id == MarketplaceListing.project_id)
        .where(MarketplaceListing.seller_id == current_user.id)
        .order_by(MarketplaceListing.created_at.desc())
    )).all()
    counts = await _order_counts(db, [listing.id for listing, _ in rows])
    return [
        _to_read(listing, project, order_count=counts.get(listing.id, 0), has_access=True)
        for listing, project in rows
    ]


@router.put("/listings/{project_id}", response_model=ListingRead)
async def save_listing(
    project_id: UUID,
    payload: ListingInput,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Create or change a listing. Every save goes to admin review."""
    project = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if project is None or project.owner_id != current_user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found.")
    if current_user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts cannot list projects.")
    config = await market.get_settings(db)
    if not config.enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The marketplace is closed right now.")
    if project.status != "Published":
        raise HTTPException(422, "Only published projects can be listed.")
    if not project.zip_storage_key:
        raise HTTPException(422, "Upload the project ZIP before listing it.")
    if not payload.ownership_confirmed:
        raise HTTPException(422, "Confirm that you wrote this project and can sell it.")
    if payload.category not in market.CATEGORIES:
        raise HTTPException(422, "Pick a category from the list.")
    if payload.license not in market.LICENSES:
        raise HTTPException(422, "Pick a license from the list.")
    price = payload.price_paise if payload.listing_type == "paid" else None
    problem = market.price_error(payload.listing_type, payload.price_paise, config)
    if problem:
        raise HTTPException(422, problem)

    listing = (await db.execute(
        select(MarketplaceListing).where(MarketplaceListing.project_id == project_id)
    )).scalar_one_or_none()
    if listing is None:
        listing = MarketplaceListing(project_id=project.id, seller_id=current_user.id)
        db.add(listing)
    listing.listing_type = payload.listing_type
    listing.price_paise = price
    listing.currency = "INR"
    listing.category = payload.category
    listing.license = payload.license
    listing.setup_instructions = payload.setup_instructions.strip()
    listing.ownership_confirmed_at = datetime.now(timezone.utc)
    listing.status = "in_review"
    await db.commit()
    await db.refresh(listing)
    return _to_read(listing, project, has_access=True)


@router.delete("/listings/{project_id}", response_model=ListingRead)
async def delist(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Take a listing down. Buyers keep their copies."""
    listing, project = await _listing_for_project(db, project_id)
    if listing.seller_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project is not in the marketplace.")
    listing.status = "delisted"
    await db.commit()
    await db.refresh(listing)
    return _to_read(listing, project, has_access=True)


@router.get("/download/{token}")
async def download_with_token(token: str, db: AsyncSession = Depends(get_db)):
    parsed = market.read_download_token(token)
    if parsed is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This download link is not valid or has expired.")
    user_id, listing_id = parsed
    user = (await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))).scalar_one_or_none()
    listing = (await db.execute(
        select(MarketplaceListing).where(MarketplaceListing.id == listing_id)
    )).scalar_one_or_none()
    if user is None or listing is None or not await market.has_access(db, user, listing):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This download link is not valid or has expired.")
    project = (await db.execute(select(Project).where(Project.id == listing.project_id))).scalar_one()
    if not project.zip_storage_key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project has no files.")
    order = (await db.execute(
        select(MarketplaceOrder).where(MarketplaceOrder.listing_id == listing.id, MarketplaceOrder.buyer_id == user.id)
    )).scalar_one_or_none()
    if order is not None:
        order.download_count = (order.download_count or 0) + 1
        order.last_download_at = datetime.now(timezone.utc)
        await db.commit()
    return await stream_archive(db, project.zip_storage_key, f"{project.slug}-source.zip")


@router.get("/{project_id}", response_model=ListingRead)
async def listing_detail(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    listing, project = await _listing_for_project(db, project_id)
    access = await market.has_access(db, current_user, listing)
    is_staff = current_user is not None and (
        current_user.id == listing.seller_id or current_user.role == UserRole.ADMIN
    )
    if not _is_public(listing, project) and not is_staff:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project is not in the marketplace.")
    return _to_read(listing, project, has_access=access)


@router.post("/{project_id}/claim", response_model=LibraryItem)
async def claim_free(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Add a free listing to the library. Claiming twice returns the same order."""
    listing, project = await _listing_for_project(db, project_id)
    if not _is_public(listing, project):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project is not in the marketplace.")
    if listing.listing_type != "free":
        raise HTTPException(status.HTTP_409_CONFLICT, "This project is paid.")
    if listing.seller_id == current_user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already own this project.")
    order = (await db.execute(
        select(MarketplaceOrder).where(
            MarketplaceOrder.listing_id == listing.id, MarketplaceOrder.buyer_id == current_user.id
        )
    )).scalar_one_or_none()
    if order is None:
        order = MarketplaceOrder(
            buyer_id=current_user.id,
            listing_id=listing.id,
            project_id=project.id,
            seller_id=listing.seller_id,
            amount_paise=0,
            currency=listing.currency,
            status="free_claimed",
        )
        db.add(order)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            order = (await db.execute(
                select(MarketplaceOrder).where(
                    MarketplaceOrder.listing_id == listing.id, MarketplaceOrder.buyer_id == current_user.id
                )
            )).scalar_one()
    elif order.status not in ACCESS_ORDER_STATUSES:
        order.status = "free_claimed"
        order.amount_paise = 0
        await db.commit()
    await db.refresh(order)
    return LibraryItem(
        order_id=order.id,
        status=order.status,
        amount_paise=order.amount_paise,
        currency=order.currency,
        created_at=order.created_at,
        listing=_to_read(listing, project, has_access=True),
    )


@router.post("/{project_id}/buy")
async def buy_paid(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    listing, project = await _listing_for_project(db, project_id)
    if not _is_public(listing, project):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project is not in the marketplace.")
    if listing.listing_type != "paid":
        raise HTTPException(status.HTTP_409_CONFLICT, "This project is free. Add it to your library instead.")
    if market.PAYMENT_PROVIDER is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Payments are coming soon.")
    raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Payments are coming soon.")


@router.post("/{project_id}/download-link")
async def make_download_link(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    listing, _project = await _listing_for_project(db, project_id)
    if not await market.has_access(db, current_user, listing):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Buy or add this project to your library first.")
    token = market.make_download_token(current_user.id, listing.id)
    return {"url": f"/api/marketplace/download/{token}", "expires_in": market.DOWNLOAD_LINK_SECONDS}


# ------------------------------------------------------------------ admin routes

@admin_router.get("/settings")
async def admin_read_settings(db: AsyncSession = Depends(get_db)):
    config = await market.get_settings(db)
    await db.commit()
    return {
        "min_price_paise": config.min_price_paise,
        "max_price_paise": config.max_price_paise,
        "commission_percent": config.commission_percent,
        "enabled": config.enabled,
    }


@admin_router.put("/settings")
async def admin_update_settings(payload: SettingsUpdate, db: AsyncSession = Depends(get_db)):
    config = await market.get_settings(db)
    changes = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    low = changes.get("min_price_paise", config.min_price_paise)
    high = changes.get("max_price_paise", config.max_price_paise)
    if low > high:
        raise HTTPException(422, "The lowest price must be below the highest price.")
    for field, value in changes.items():
        setattr(config, field, value)
    await db.commit()
    return await admin_read_settings(db)


@admin_router.get("/queue", response_model=ListingPage)
async def review_queue(
    listing_status: str = Query("in_review", alias="status", max_length=20),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    base = (
        select(MarketplaceListing, Project)
        .join(Project, Project.id == MarketplaceListing.project_id)
        .where(MarketplaceListing.status == listing_status)
    )
    total = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    rows = (await db.execute(
        base.order_by(MarketplaceListing.updated_at.asc(), MarketplaceListing.id).limit(limit).offset(offset)
    )).all()
    return ListingPage(items=[_to_read(listing, project, has_access=True) for listing, project in rows], total=total)


@admin_router.post("/{listing_id}/review", response_model=ListingRead)
async def review_listing(listing_id: UUID, payload: ReviewInput, db: AsyncSession = Depends(get_db)):
    listing = (await db.execute(
        select(MarketplaceListing).where(MarketplaceListing.id == listing_id)
    )).scalar_one_or_none()
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.status not in ("in_review", "changes_requested"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only listings waiting for review can be reviewed.")
    note = (payload.note or "").strip() or None
    if payload.action != "approve" and not note:
        raise HTTPException(422, "Add a note so the seller knows what to fix.")
    now = datetime.now(timezone.utc)
    listing.status = {"approve": "live", "request_changes": "changes_requested", "reject": "rejected"}[payload.action]
    listing.reviewer_notes = note
    listing.reviewed_at = now
    if payload.action == "approve":
        listing.live_at = now
    await db.commit()
    await db.refresh(listing)
    project = (await db.execute(select(Project).where(Project.id == listing.project_id))).scalar_one()
    return _to_read(listing, project, has_access=True)
