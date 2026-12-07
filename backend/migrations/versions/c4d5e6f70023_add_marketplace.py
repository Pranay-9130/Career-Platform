"""add marketplace settings, listings and orders

Revision ID: c4d5e6f70023
Revises: f6a7b8c9d032
"""
from alembic import op
import sqlalchemy as sa


revision = "c4d5e6f70023"
down_revision = "f6a7b8c9d032"
branch_labels = None
depends_on = None


def _timestamps():
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "marketplace_settings" not in existing:
        op.create_table(
            "marketplace_settings",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("min_price_paise", sa.Integer(), nullable=False),
            sa.Column("max_price_paise", sa.Integer(), nullable=False),
            sa.Column("commission_percent", sa.Integer(), nullable=False),
            sa.Column("enabled", sa.Boolean(), nullable=False),
            *_timestamps(),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_marketplace_settings_created_at", "marketplace_settings", ["created_at"])
    if "marketplace_listings" not in existing:
        op.create_table(
            "marketplace_listings",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("project_id", sa.Uuid(), nullable=False),
            sa.Column("seller_id", sa.Uuid(), nullable=False),
            sa.Column("listing_type", sa.String(length=10), nullable=False),
            sa.Column("price_paise", sa.Integer(), nullable=True),
            sa.Column("currency", sa.String(length=3), nullable=False),
            sa.Column("category", sa.String(length=40), nullable=False),
            sa.Column("license", sa.String(length=40), nullable=False),
            sa.Column("setup_instructions", sa.Text(), nullable=False),
            sa.Column("ownership_confirmed_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("reviewer_notes", sa.Text(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("live_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["seller_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_marketplace_listings_project_id", "marketplace_listings", ["project_id"], unique=True)
        op.create_index("ix_marketplace_listings_seller_id", "marketplace_listings", ["seller_id"])
        op.create_index("ix_marketplace_listings_category", "marketplace_listings", ["category"])
        op.create_index("ix_marketplace_listings_status", "marketplace_listings", ["status"])
        op.create_index("ix_marketplace_listings_created_at", "marketplace_listings", ["created_at"])
    if "marketplace_orders" not in existing:
        op.create_table(
            "marketplace_orders",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("buyer_id", sa.Uuid(), nullable=False),
            sa.Column("listing_id", sa.Uuid(), nullable=False),
            sa.Column("project_id", sa.Uuid(), nullable=False),
            sa.Column("seller_id", sa.Uuid(), nullable=True),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("currency", sa.String(length=3), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("provider", sa.String(length=30), nullable=True),
            sa.Column("provider_order_id", sa.String(length=100), nullable=True),
            sa.Column("provider_payment_id", sa.String(length=100), nullable=True),
            sa.Column("download_count", sa.Integer(), nullable=False),
            sa.Column("last_download_at", sa.DateTime(timezone=True), nullable=True),
            *_timestamps(),
            sa.ForeignKeyConstraint(["buyer_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["listing_id"], ["marketplace_listings.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["seller_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("buyer_id", "listing_id", name="uq_marketplace_orders_buyer_listing"),
        )
        for column in ("buyer_id", "listing_id", "project_id", "seller_id", "status", "created_at"):
            op.create_index(f"ix_marketplace_orders_{column}", "marketplace_orders", [column])


def downgrade() -> None:
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    for table in ("marketplace_orders", "marketplace_listings", "marketplace_settings"):
        if table in existing:
            op.drop_table(table)
