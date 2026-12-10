"""Telling students about a new job: who it goes to and what it says."""
from datetime import datetime, timezone
from typing import Any, Optional

from app.core.config import settings
from app.models.job import Job

ALL_BATCHES = "All Batches"
SUBJECT_MAX_CHARS = 200


def job_batches(job: Job) -> list[int]:
    """The graduation years a job is open to; empty when it is open to every batch."""
    years = set()
    for raw in job.eligible_batches or []:
        text = str(raw).strip()
        if text == ALL_BATCHES:
            return []
        if text.isdigit():
            years.add(int(text))
    return sorted(years)


def audience_for(job: Job, eligible_only: bool) -> dict[str, Any]:
    years = job_batches(job) if eligible_only else []
    return {"graduation_years": years} if years else {}


def closed_reason(job: Job, now: Optional[datetime] = None) -> Optional[str]:
    """Why students cannot be told about this job yet, or None when they can."""
    if not job.is_active:
        return "Publish this job before telling students about it."
    deadline = job.deadline
    if deadline is not None:
        if deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=timezone.utc)
        if deadline < (now or datetime.now(timezone.utc)):
            return "The deadline for this job has passed."
    return None


def _deadline_text(job: Job) -> Optional[str]:
    return f"Apply by {job.deadline.strftime('%d %b %Y')}." if job.deadline else None


def notification_text(job: Job) -> tuple[str, str]:
    title = f"New job: {job.title} at {job.company_name}"
    message = " ".join(part for part in (f"{job.company_name} is hiring for {job.title}.", _deadline_text(job)) if part)
    return title, message


def email_text(job: Job) -> tuple[str, str]:
    subject = f"New job on AspirePath: {job.title} at {job.company_name}"
    if len(subject) > SUBJECT_MAX_CHARS:
        subject = subject[: SUBJECT_MAX_CHARS - 3].rstrip() + "..."
    where = f"Where: {job.location} ({job.work_mode})." if job.location and job.work_mode else None
    link = f"{settings.FRONTEND_URL.rstrip('/')}/jobs/{job.id}"
    paragraphs = [
        f"{job.company_name} is hiring for {job.title}.",
        " ".join(part for part in (where, _deadline_text(job)) if part),
        f"See the details and apply on AspirePath: {link}",
    ]
    return subject, "\n\n".join(p for p in paragraphs if p)
