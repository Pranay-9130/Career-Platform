from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid

from app.models.base import BaseUUIDModel

LISTING_STATUSES = ("in_review", "live", "changes_requested", "rejected", "delisted")
# Everything in the marketplace is free; a claim puts a project in the student's library.
ORDER_STATUSES = ("claimed",)
ACCESS_ORDER_STATUSES = ("claimed",)


class MarketplaceSettings(BaseUUIDModel):
    """One row with the marketplace switch admins can change."""

    __tablename__ = "marketplace_settings"

    enabled = Column(Boolean, nullable=False, default=True)


class MarketplaceListing(BaseUUIDModel):
    """A project shared for free in the marketplace. One per project."""

    __tablename__ = "marketplace_listings"

    project_id = Column(
        Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    seller_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(40), nullable=False, index=True)
    license = Column(String(40), nullable=False)
    setup_instructions = Column(Text, nullable=False, default="")
    ownership_confirmed_at = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="in_review", index=True)
    reviewer_notes = Column(Text, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    live_at = Column(DateTime(timezone=True), nullable=True)


class MarketplaceOrder(BaseUUIDModel):
    """A free claim: the project is in the student's library."""

    __tablename__ = "marketplace_orders"
    __table_args__ = (UniqueConstraint("buyer_id", "listing_id", name="uq_marketplace_orders_buyer_listing"),)

    buyer_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id = Column(
        Uuid(as_uuid=True), ForeignKey("marketplace_listings.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id = Column(Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    status = Column(String(20), nullable=False, default="claimed", index=True)
    download_count = Column(Integer, nullable=False, default=0)
    last_download_at = Column(DateTime(timezone=True), nullable=True)
