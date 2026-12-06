from sqlalchemy import JSON, Column, ForeignKey, Integer, String, Text, Uuid

from app.models.base import BaseUUIDModel


class AdminAuditLog(BaseUUIDModel):
    """One admin write action: who did what to which record."""

    __tablename__ = "admin_audit_logs"

    admin_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    # Kept so the log still reads after the admin account is gone.
    admin_email = Column(String(255), nullable=True)
    action = Column(String(200), nullable=False, index=True)
    target_id = Column(String(200), nullable=True, index=True)
    details = Column(JSON, nullable=False, default=dict)
    ip_address = Column(String(64), nullable=True)


class AdminEmailCampaign(BaseUUIDModel):
    """A bulk email from an admin to a group of students."""

    __tablename__ = "admin_email_campaigns"

    created_by = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    subject = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    audience = Column(JSON, nullable=False, default=dict)
    status = Column(String(20), nullable=False, default="queued", index=True)
    total = Column(Integer, nullable=False, default=0)
    sent = Column(Integer, nullable=False, default=0)
    failed = Column(Integer, nullable=False, default=0)


class EmailOptOut(BaseUUIDModel):
    """A student who does not want announcement emails from admins."""

    __tablename__ = "email_opt_outs"

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
