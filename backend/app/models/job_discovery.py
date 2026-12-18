"""Jobs and internships fetched from outside providers (Jooble, Youth4work), waiting for an admin."""
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint, Uuid

from app.models.base import BaseUUIDModel


class DiscoveredJob(BaseUUIDModel):
    __tablename__ = "discovered_jobs"
    __table_args__ = (UniqueConstraint("source", "source_id", name="uq_discovered_jobs_source_id"),)

    source = Column(String(30), nullable=False, index=True)  # jooble, youth4work
    source_id = Column(String(100), nullable=False)
    url_key = Column(String(500), nullable=False, index=True)  # normalized listing URL, for duplicates
    title = Column(String(200), nullable=False)
    company_name = Column(String(200), nullable=True)
    location = Column(String(150), nullable=True)
    job_type = Column(String(50), nullable=True)  # None = the provider did not say
    work_mode = Column(String(50), nullable=True)
    salary = Column(String(100), nullable=True)
    experience = Column(String(100), nullable=True)
    skills = Column(JSON, default=list, nullable=False)
    summary = Column(Text, nullable=True)
    apply_url = Column(String(500), nullable=False)
    posted_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False, default="pending", index=True)  # pending, approved, rejected, archived
    reason = Column(Text, nullable=True)
    job_id = Column(Uuid, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True)
    decided_by = Column(Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    last_seen_at = Column(DateTime(timezone=True), nullable=True)


class DiscoveryFetch(BaseUUIDModel):
    """One call to a provider. Used for quota counts, last fetch time and errors."""
    __tablename__ = "discovery_fetches"

    source = Column(String(30), nullable=False, index=True)
    keywords = Column(String(200), nullable=True)
    location = Column(String(150), nullable=True)
    page = Column(Integer, nullable=False, default=1)
    ok = Column(Boolean, nullable=False, default=False)
    status_code = Column(Integer, nullable=True)
    error = Column(String(300), nullable=True)
    found = Column(Integer, nullable=False, default=0)
    added = Column(Integer, nullable=False, default=0)
    admin_id = Column(Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
