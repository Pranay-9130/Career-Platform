from sqlalchemy import Column, String, Text, Boolean, ForeignKey, Uuid
from sqlalchemy.orm import relationship, validates
from app.models.base import BaseUUIDModel

TITLE_MAX_CHARS = 200

class Notification(BaseUUIDModel):
    """
    In-app notification entity for alerts, moderation updates, and application reminders.
    """
    __tablename__ = "notifications"

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title = Column(String(TITLE_MAX_CHARS), nullable=False)
    message = Column(Text, nullable=False)
    type = Column(String(50), nullable=False, default="INFO")  # INFO, SUCCESS, WARNING, MODERATION, APPLICATION
    link_url = Column(String(500), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)

    user = relationship("User", backref="notifications", lazy="selectin")

    @validates("title")
    def _fit_title(self, key, value):
        # Titles include project and job names, which can fill the column on their own.
        if value and len(value) > TITLE_MAX_CHARS:
            return value[: TITLE_MAX_CHARS - 3].rstrip() + "..."
        return value

    def __repr__(self) -> str:
        return f"<Notification {self.title} (user_id={self.user_id}, read={self.is_read})>"
