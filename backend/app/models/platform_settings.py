from sqlalchemy import JSON, Column, String

from app.models.base import BaseUUIDModel


class PlatformSettings(BaseUUIDModel):
    """Admin-editable settings, stored as one row per key."""

    __tablename__ = "platform_settings"

    key = Column(String(60), unique=True, nullable=False, index=True)
    value = Column(JSON, nullable=False, default=dict)
