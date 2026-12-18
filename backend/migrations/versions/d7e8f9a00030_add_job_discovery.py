"""add job discovery (imported listings, fetch log, jobs.source_name)

Revision ID: d7e8f9a00030
Revises: c6d7e8f90029
"""
from alembic import op
import sqlalchemy as sa


revision = "d7e8f9a00030"
down_revision = "c6d7e8f90029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())
    if "source_name" not in {c["name"] for c in inspector.get_columns("jobs")}:
        op.add_column("jobs", sa.Column("source_name", sa.String(length=50), nullable=True))
    if "discovered_jobs" not in tables:
        op.create_table(
            "discovered_jobs",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("source", sa.String(length=30), nullable=False),
            sa.Column("source_id", sa.String(length=100), nullable=False),
            sa.Column("url_key", sa.String(length=500), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("company_name", sa.String(length=200), nullable=True),
            sa.Column("location", sa.String(length=150), nullable=True),
            sa.Column("job_type", sa.String(length=50), nullable=True),
            sa.Column("work_mode", sa.String(length=50), nullable=True),
            sa.Column("salary", sa.String(length=100), nullable=True),
            sa.Column("experience", sa.String(length=100), nullable=True),
            sa.Column("skills", sa.JSON(), nullable=False),
            sa.Column("summary", sa.Text(), nullable=True),
            sa.Column("apply_url", sa.String(length=500), nullable=False),
            sa.Column("posted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("job_id", sa.Uuid(), nullable=True),
            sa.Column("decided_by", sa.Uuid(), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("source", "source_id", name="uq_discovered_jobs_source_id"),
        )
        op.create_index("ix_discovered_jobs_source", "discovered_jobs", ["source"])
        op.create_index("ix_discovered_jobs_url_key", "discovered_jobs", ["url_key"])
        op.create_index("ix_discovered_jobs_status", "discovered_jobs", ["status"])
    if "discovery_fetches" not in tables:
        op.create_table(
            "discovery_fetches",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("source", sa.String(length=30), nullable=False),
            sa.Column("keywords", sa.String(length=200), nullable=True),
            sa.Column("location", sa.String(length=150), nullable=True),
            sa.Column("page", sa.Integer(), nullable=False),
            sa.Column("ok", sa.Boolean(), nullable=False),
            sa.Column("status_code", sa.Integer(), nullable=True),
            sa.Column("error", sa.String(length=300), nullable=True),
            sa.Column("found", sa.Integer(), nullable=False),
            sa.Column("added", sa.Integer(), nullable=False),
            sa.Column("admin_id", sa.Uuid(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["admin_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_discovery_fetches_source", "discovery_fetches", ["source"])


def downgrade() -> None:
    op.drop_table("discovery_fetches")
    op.drop_table("discovered_jobs")
    op.drop_column("jobs", "source_name")
