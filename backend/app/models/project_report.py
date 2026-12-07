from sqlalchemy import Column, DateTime, ForeignKey, String, Text, Uuid

from app.models.base import BaseUUIDModel

REPORT_REASONS = ("copied", "broken_link", "harmful", "spam", "other")
REPORT_STATUSES = ("open", "resolved", "dismissed")


class ProjectReport(BaseUUIDModel):
    """A student's report that a published project breaks the rules."""

    __tablename__ = "project_reports"

    project_id = Column(Uuid(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    # Kept when the reporter deletes their account, without saying who they were.
    reporter_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reason = Column(String(30), nullable=False)
    details = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="open", index=True)
    admin_note = Column(Text, nullable=True)
    resolved_by_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
