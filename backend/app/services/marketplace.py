"""Marketplace rules: prices, who may download, and short-lived download links."""
import base64
import hashlib
import hmac
import time
import uuid
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.marketplace import (
    ACCESS_ORDER_STATUSES,
    MarketplaceListing,
    MarketplaceOrder,
    MarketplaceSettings,
)
from app.models.user import User, UserRole

CATEGORIES = ("Web", "Mobile", "ML/AI", "Data", "IoT", "Other")
LICENSES = ("MIT", "Apache-2.0", "GPL-3.0", "personal-use", "commercial-use")
DOWNLOAD_LINK_SECONDS = 600
# Set to a provider name once item 04 adds payments.
PAYMENT_PROVIDER: Optional[str] = None


async def get_settings(db: AsyncSession) -> MarketplaceSettings:
    row = (await db.execute(select(MarketplaceSettings).limit(1))).scalar_one_or_none()
    if row is None:
        row = MarketplaceSettings(min_price_paise=1900, max_price_paise=999900, commission_percent=0, enabled=True)
        db.add(row)
        await db.flush()
    return row


def price_error(listing_type: str, price_paise: Optional[int], config: MarketplaceSettings) -> Optional[str]:
    """Return a message when the price does not fit the listing type and limits."""
    if listing_type == "free":
        return None if not price_paise else "A free listing cannot have a price."
    if price_paise is None:
        return "Set a price for a paid listing."
    if price_paise < config.min_price_paise:
        return f"The lowest price is Rs {config.min_price_paise // 100}."
    if price_paise > config.max_price_paise:
        return f"The highest price is Rs {config.max_price_paise // 100}."
    return None


async def has_access(db: AsyncSession, user: Optional[User], listing: MarketplaceListing) -> bool:
    """Seller, admins, and buyers with a paid or claimed order can get the files."""
    if user is None:
        return False
    if user.role == UserRole.ADMIN or user.id == listing.seller_id:
        return True
    order_id = (await db.execute(
        select(MarketplaceOrder.id).where(
            MarketplaceOrder.listing_id == listing.id,
            MarketplaceOrder.buyer_id == user.id,
            MarketplaceOrder.status.in_(ACCESS_ORDER_STATUSES),
        )
    )).scalar_one_or_none()
    return order_id is not None


def _sign(message: bytes) -> str:
    digest = hmac.new(settings.JWT_SECRET.encode(), b"marketplace-download:" + message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def make_download_token(user_id: uuid.UUID, listing_id: uuid.UUID, now: Optional[float] = None) -> str:
    expires = int((now if now is not None else time.time()) + DOWNLOAD_LINK_SECONDS)
    body = f"{user_id.hex}.{listing_id.hex}.{expires}"
    return f"{body}.{_sign(body.encode())}"


def read_download_token(token: str, now: Optional[float] = None) -> Optional[tuple[uuid.UUID, uuid.UUID]]:
    """Return (user_id, listing_id) for a valid, unexpired token, else None."""
    parts = token.split(".")
    if len(parts) != 4:
        return None
    user_hex, listing_hex, expires, signature = parts
    body = f"{user_hex}.{listing_hex}.{expires}"
    if not hmac.compare_digest(signature, _sign(body.encode())):
        return None
    try:
        if int(expires) < (now if now is not None else time.time()):
            return None
        return uuid.UUID(hex=user_hex), uuid.UUID(hex=listing_hex)
    except ValueError:
        return None


async def send_live_listing_back_to_review(db: AsyncSession, project_id: uuid.UUID) -> None:
    """A changed archive on a live listing needs a new review before buyers see it."""
    listing = (await db.execute(
        select(MarketplaceListing).where(MarketplaceListing.project_id == project_id)
    )).scalar_one_or_none()
    if listing and listing.status == "live":
        listing.status = "in_review"


# Once listed, files stay private even after delisting, so earlier buyers are not undercut.
PRIVATE_FILE_STATUSES = ("in_review", "live", "changes_requested", "delisted")


async def private_listing(db: AsyncSession, project_id: uuid.UUID) -> Optional[MarketplaceListing]:
    """The listing that makes this project's files private, if there is one."""
    return (await db.execute(
        select(MarketplaceListing).where(
            MarketplaceListing.project_id == project_id,
            MarketplaceListing.status.in_(PRIVATE_FILE_STATUSES),
        )
    )).scalar_one_or_none()
