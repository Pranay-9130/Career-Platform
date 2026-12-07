from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid

from app.models.base import BaseUUIDModel

LISTING_TYPES = ("free", "paid")
LISTING_STATUSES = ("in_review", "live", "changes_requested", "rejected", "delisted")
ORDER_STATUSES = ("pending", "paid", "free_claimed", "refunded", "failed")
# Orders that give the buyer the files.
ACCESS_ORDER_STATUSES = ("paid", "free_claimed")


class MarketplaceSettings(BaseUUIDModel):
    """One row with the marketplace limits admins can change."""

    __tablename__ = "marketplace_settings"

    min_price_paise = Column(Integer, nullable=False, default=1900)
    max_price_paise = Column(Integer, nullable=False, default=999900)
    # Placeholder until payments (item 04) are set up.
    commission_percent = Column(Integer, nullable=False, default=0)
    enabled = Column(Boolean, nullable=False, default=True)


class MarketplaceListing(BaseUUIDModel):
    """A project offered in the marketplace, free or paid. One per project."""

    __tablename__ = "marketplace_listings"

    project_id = Column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    seller_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_type = Column(String(10), nullable=False, default="free")
    price_paise = Column(Integer, nullable=True)
    currency = Column(String(3), nullable=False, default="INR")
    category = Column(String(40), nullable=False, index=True)
    license = Column(String(40), nullable=False)
    setup_instructions = Column(Text, nullable=False, default="")
    ownership_confirmed_at = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="in_review", index=True)
    reviewer_notes = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    live_at = Column(DateTime(timezone=True), nullable=True)


class MarketplaceOrder(BaseUUIDModel):
    """A purchase or free claim. The price is copied so later price changes do not touch it."""

    __tablename__ = "marketplace_orders"
    __table_args__ = (UniqueConstraint("buyer_id", "listing_id", name="uq_marketplace_orders_buyer_listing"),)

    buyer_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id = Column(
        Uuid(as_uuid=True), ForeignKey("marketplace_listings.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    amount_paise = Column(Integer, nullable=False, default=0)
    currency = Column(String(3), nullable=False, default="INR")
    status = Column(String(20), nullable=False, default="pending", index=True)
    provider = Column(String(30), nullable=True)
    provider_order_id = Column(String(100), nullable=True)
    provider_payment_id = Column(String(100), nullable=True)
    download_count = Column(Integer, nullable=False, default=0)
    last_download_at = Column(DateTime(timezone=True), nullable=True)
