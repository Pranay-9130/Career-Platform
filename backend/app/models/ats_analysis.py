from sqlalchemy import JSON, Column, ForeignKey, Integer, String, Text, Uuid

from app.models.base import BaseUUIDModel


class AtsAnalysis(BaseUUIDModel):
    """One saved ATS check, so a student can see their score over time."""

    __tablename__ = "ats_analyses"

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    resume_id = Column(Uuid(as_uuid=True), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True)
    analysis_mode = Column(String(20), nullable=False)
    score = Column(Integer, nullable=False)
    resume_title = Column(String(200), nullable=True)
    target_title = Column(String(200), nullable=True)
    job_excerpt = Column(Text, nullable=True)
    result = Column(JSON, nullable=False, default=dict)
