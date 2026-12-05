from sqlalchemy import Column, DateTime, ForeignKey, Uuid

from app.models.base import BaseUUIDModel


class AccountDeletionRequest(BaseUUIDModel):
    """A student's request to delete their account, carried out after a grace period."""

    __tablename__ = "account_deletion_requests"

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    purge_after = Column(DateTime(timezone=True), nullable=False, index=True)
