from sqlalchemy import JSON, Boolean, Column, ForeignKey, Integer, UniqueConstraint, Uuid

from app.models.base import BaseUUIDModel


class JobAnnouncement(BaseUUIDModel):
    """The one time students were told about a job, in-app, by email or both."""

    __tablename__ = "job_announcements"

    job_id = Column(Uuid(as_uuid=True), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False)
    sent_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    in_app = Column(Boolean, nullable=False, default=False)
    in_app_count = Column(Integer, nullable=False, default=0)
    email_campaign_id = Column(
        Uuid(as_uuid=True), ForeignKey("admin_email_campaigns.id", ondelete="SET NULL"), nullable=True
    )
    # Graduation years the announcement went to; empty means every student.
    batches = Column(JSON, nullable=False, default=list)

    __table_args__ = (UniqueConstraint("job_id", name="uq_job_announcements_job_id"),)
