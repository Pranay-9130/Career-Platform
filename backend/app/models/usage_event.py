from sqlalchemy import Column, ForeignKey, String, Uuid

from app.models.base import BaseUUIDModel

# Kinds of activity that leave no other dated row behind.
USAGE_EVENT_KINDS = ("template_download", "prep_download", "kit_tool_use", "resume_export")


class UsageEvent(BaseUUIDModel):
    """One dated use of a feature, counted on the admin dashboard."""

    __tablename__ = "usage_events"

    kind = Column(String(40), nullable=False, index=True)
    # Anonymous downloads have no user; deleted accounts are cleared to null.
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    subject = Column(String(255), nullable=True)
