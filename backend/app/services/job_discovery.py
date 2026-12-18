"""Job discovery: admins fetch listings from Jooble India and Youth4work, review them, and publish.

Rules:
- Calls happen only when an admin presses Fetch. Students never trigger a provider call.
- Fields a provider does not give stay empty (shown as "Not specified"). Nothing is guessed.
- A listing is a duplicate when its source id, or its normalized URL, is already stored.
- Every call is logged for quota counts, last fetch time and errors.
- The Jooble key comes from JOOBLE_API_KEY and is never logged or returned.
"""
from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlsplit, urlunsplit

import httpx
from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.job import Job
from app.models.job_discovery import DiscoveredJob, DiscoveryFetch
from app.models.user import User

SOURCES = {"jooble": "Jooble", "youth4work": "Youth4work"}
JOOBLE_URL = "https://in.jooble.org/api/{key}"
YOUTH4WORK_URL = "https://mcp.youth4work.com/api/v1/public/tools/search_jobs"
YOUTH4WORK_TYPES = {"full-time", "part-time", "internship", "work-from-home"}
TIMEOUT = httpx.Timeout(15.0, connect=8.0)
NOT_SPECIFIED = "Not specified"
TAG_RE = re.compile(r"<[^>]+>")
SPACE_RE = re.compile(r"\s+")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class Listing:
    source_id: str
    title: str
    apply_url: str
    company_name: Optional[str] = None
    location: Optional[str] = None
    job_type: Optional[str] = None
    work_mode: Optional[str] = None
    salary: Optional[str] = None
    experience: Optional[str] = None
    skills: list = field(default_factory=list)
    summary: Optional[str] = None
    posted_at: Optional[datetime] = None


def clean_text(value, limit: int) -> Optional[str]:
    text = SPACE_RE.sub(" ", html.unescape(TAG_RE.sub(" ", str(value or "")))).strip()
    return text[:limit] or None


def url_key(url: str) -> str:
    """Same listing, same key: lower-case host, no query, fragment or trailing slash."""
    parts = urlsplit((url or "").strip())
    path = parts.path.rstrip("/")
    return urlunsplit(("https", parts.netloc.lower().removeprefix("www."), path, "", ""))[:500]


def _date(value) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value)[:19])
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _https(url) -> Optional[str]:
    url = str(url or "").strip()
    return url[:500] if url.startswith("https://") else None


def parse_jooble(data: dict) -> list[Listing]:
    out = []
    for item in data.get("jobs") or []:
        link = _https(item.get("link"))
        title = clean_text(item.get("title"), 200)
        if not link or not title or item.get("id") is None:
            continue
        kind = clean_text(item.get("type"), 50)
        location = clean_text(item.get("location"), 150)
        out.append(Listing(
            source_id=str(item["id"]),
            title=title,
            apply_url=link,
            company_name=clean_text(item.get("company"), 200),
            location=location,
            job_type=_job_type(kind),
            work_mode="Remote" if location and "remote" in location.lower() else None,
            salary=clean_text(item.get("salary"), 100),
            summary=clean_text(item.get("snippet"), 4000),
            posted_at=_date(item.get("updated")),
        ))
    return out


def parse_youth4work(data: dict) -> list[Listing]:
    out = []
    for item in data.get("results") or []:
        link = _https(item.get("url"))
        title = clean_text(item.get("title"), 200)
        if not link or not title or item.get("id") is None:
            continue
        kind = (item.get("type") or "").lower()
        city = clean_text(item.get("city"), 150)
        remote = kind == "work-from-home" or (city or "").lower() == "work from home"
        salary = clean_text(item.get("salaryLakhsPerYear"), 60)
        years = clean_text(item.get("experienceYears"), 40)
        skills = [s.strip() for s in str(item.get("skills") or "").split(",") if s.strip()][:20]
        out.append(Listing(
            source_id=str(item["id"]),
            title=title,
            apply_url=link,
            company_name=clean_text(item.get("company"), 200),
            location=city,
            job_type=_job_type(kind),
            work_mode="Remote" if remote else None,
            salary=f"{salary} lakhs per year" if salary else None,
            experience=f"{years} years" if years else None,
            skills=skills,
            posted_at=_date(item.get("posted")),
        ))
    return out


def _job_type(kind: Optional[str]) -> Optional[str]:
    kind = (kind or "").lower()
    if "intern" in kind:
        return "Internship"
    if "part" in kind:
        return "Part-time"
    if "full" in kind:
        return "Full-time"
    if "contract" in kind:
        return "Contract"
    return None


# ------------------------------------------------------------------ quota

async def usage(db: AsyncSession) -> dict:
    now = utcnow()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    async def count(source: str, since: datetime) -> int:
        return (await db.execute(
            select(func.count(DiscoveryFetch.id)).where(DiscoveryFetch.source == source, DiscoveryFetch.created_at >= since)
        )).scalar_one()

    async def last(source: str) -> Optional[DiscoveryFetch]:
        return (await db.execute(
            select(DiscoveryFetch).where(DiscoveryFetch.source == source).order_by(DiscoveryFetch.created_at.desc()).limit(1)
        )).scalar_one_or_none()

    result = {}
    for source, name in SOURCES.items():
        row = await last(source)
        result[source] = {
            "name": name,
            "configured": bool(settings.JOOBLE_API_KEY) if source == "jooble" else True,
            "calls_today": await count(source, day_start),
            "daily_limit": int(settings.JOOBLE_DAILY_LIMIT) if source == "jooble" else None,
            "calls_last_minute": await count(source, now - timedelta(minutes=1)),
            "per_minute_limit": int(settings.YOUTH4WORK_PER_MINUTE_LIMIT) if source == "youth4work" else None,
            "last_fetch_at": row.created_at if row else None,
            "last_ok": row.ok if row else None,
            "last_error": row.error if row else None,
        }
    return result


async def _check_quota(db: AsyncSession, source: str) -> None:
    info = (await usage(db))[source]
    if source == "jooble":
        if not info["configured"]:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Jooble is not set up. Add JOOBLE_API_KEY on the server.")
        if info["calls_today"] >= info["daily_limit"]:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Jooble's daily limit is used up. Try again tomorrow.")
    elif info["calls_last_minute"] >= info["per_minute_limit"]:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many Youth4work searches this minute. Wait a moment.")


# ------------------------------------------------------------------ fetch

async def call_provider(source: str, keywords: str, location: str, job_type: Optional[str], page: int) -> tuple[int, dict]:
    """Returns (HTTP status, JSON). Kept separate so tests can replace it."""
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        if source == "jooble":
            body = {"keywords": keywords, "location": location, "page": page, "ResultOnPage": 20}
            res = await client.post(JOOBLE_URL.format(key=settings.JOOBLE_API_KEY), json=body)
        else:
            body = {"query": keywords, "city": location, "page": page}
            if job_type:
                body["type"] = job_type
            res = await client.post(YOUTH4WORK_URL, json={k: v for k, v in body.items() if v not in ("", None)})
        try:
            data = res.json()
        except ValueError:
            data = {}
        return res.status_code, data


async def fetch(
    db: AsyncSession, admin: User, source: str, keywords: str, location: str, job_type: Optional[str], page: int
) -> dict:
    if source not in SOURCES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pick Jooble or Youth4work.")
    keywords = (keywords or "").strip()[:200]
    location = (location or "").strip()[:150]
    if source == "jooble":
        # Jooble has no type filter, so an internship search goes into the keywords.
        if job_type == "internship" and "intern" not in keywords.lower():
            keywords = f"{keywords} internship".strip()
        job_type = None
    if source == "youth4work" and job_type and job_type not in YOUTH4WORK_TYPES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown Youth4work type.")
    page = max(1, min(int(page or 1), 50))
    await _check_quota(db, source)

    log = DiscoveryFetch(source=source, keywords=keywords or None, location=location or None, page=page,
                         ok=False, found=0, added=0, admin_id=admin.id)
    db.add(log)
    try:
        code, data = await call_provider(source, keywords, location, job_type, page)
    except httpx.TimeoutException:
        log.error = "The provider took too long to answer."
        await db.commit()
        raise HTTPException(status.HTTP_504_GATEWAY_TIMEOUT, f"{SOURCES[source]} took too long. Try again.")
    except httpx.HTTPError:
        log.error = "Could not reach the provider."
        await db.commit()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Could not reach {SOURCES[source]}. Try again.")
    log.status_code = code
    if code == 429:
        log.error = "The provider says the rate limit is reached."
        await db.commit()
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"{SOURCES[source]} rate limit reached. Try later.")
    if code >= 400:
        log.error = f"The provider answered {code}."
        await db.commit()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"{SOURCES[source]} answered with an error ({code}).")

    listings = parse_jooble(data) if source == "jooble" else parse_youth4work(data)
    added, duplicates = 0, 0
    now = utcnow()
    for item in listings:
        key = url_key(item.apply_url)
        existing = (await db.execute(
            select(DiscoveredJob).where(
                or_(
                    (DiscoveredJob.source == source) & (DiscoveredJob.source_id == item.source_id),
                    DiscoveredJob.url_key == key,
                )
            ).limit(1)
        )).scalar_one_or_none()
        if existing:
            existing.last_seen_at = now
            duplicates += 1
            continue
        db.add(DiscoveredJob(
            source=source, source_id=item.source_id, url_key=key, title=item.title,
            company_name=item.company_name, location=item.location, job_type=item.job_type,
            work_mode=item.work_mode, salary=item.salary, experience=item.experience, skills=item.skills,
            summary=item.summary, apply_url=item.apply_url, posted_at=item.posted_at,
            status="pending", last_seen_at=now,
        ))
        await db.flush()
        added += 1
    log.ok = True
    log.found = len(listings)
    log.added = added
    total = data.get("totalCount") if source == "jooble" else None
    has_more = bool(data.get("hasMore")) if source == "youth4work" else (total or 0) > page * 20
    await db.commit()
    return {"found": len(listings), "added": added, "duplicates": duplicates, "page": page, "has_more": has_more}


# ------------------------------------------------------------------ review

EDITABLE = ("title", "company_name", "location", "job_type", "work_mode", "salary", "experience", "summary", "apply_url")


async def get(db: AsyncSession, item_id) -> DiscoveredJob:
    row = await db.get(DiscoveredJob, item_id)
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    return row


def edit(row: DiscoveredJob, changes: dict) -> None:
    if row.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only listings waiting for review can be edited.")
    for name in EDITABLE:
        if name not in changes:
            continue
        value = changes[name]
        value = value.strip() if isinstance(value, str) else value
        if name in ("title", "apply_url") and not value:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"The {name.replace('_', ' ')} cannot be empty.")
        if name == "apply_url" and not _https(value):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use an https:// application link.")
        setattr(row, name, value or None)


async def link_works(url: str) -> bool:
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(8.0), follow_redirects=True) as client:
            res = await client.get(url, headers={"User-Agent": "AspirePath link check"})
            return res.status_code < 400
    except httpx.HTTPError:
        return False


async def approve(db: AsyncSession, row: DiscoveredJob, admin: User, skip_link_check: bool = False) -> Job:
    if row.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This listing is {row.status}.")
    if not row.job_type:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The source did not say the job type. Pick one first.")
    if not skip_link_check and not await link_works(row.apply_url):
        raise HTTPException(status.HTTP_409_CONFLICT, "The application link did not open. Check it, or publish anyway.")
    source = SOURCES.get(row.source, row.source)
    description = row.summary or "The source did not give a description. Open the original listing for details."
    job = Job(
        title=row.title,
        company_name=row.company_name or NOT_SPECIFIED,
        domain=NOT_SPECIFIED,
        job_type=row.job_type,
        work_mode=row.work_mode or NOT_SPECIFIED,
        location=row.location or NOT_SPECIFIED,
        stipend_or_salary=row.salary or NOT_SPECIFIED,
        experience_level="Internship" if row.job_type == "Internship" else NOT_SPECIFIED,
        experience_requirements=row.experience,
        skills_required=list(row.skills or []),
        description=f"{description}\n\nListed on {source}. Apply on the original listing.",
        responsibilities=[],
        requirements=[],
        apply_url=row.apply_url,
        application_method="EXTERNAL_URL",
        application_url=row.apply_url,
        is_active=True,
        is_featured=False,
        eligible_batches=[],
        eligible_qualifications=[],
        source_name=source,
    )
    db.add(job)
    await db.flush()
    row.status = "approved"
    row.job_id = job.id
    row.decided_by = admin.id
    row.decided_at = utcnow()
    await db.commit()
    return job


async def reject(db: AsyncSession, row: DiscoveredJob, admin: User, reason: Optional[str]) -> None:
    if row.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This listing is {row.status}.")
    row.status = "rejected"
    row.reason = (reason or "").strip()[:500] or None
    row.decided_by = admin.id
    row.decided_at = utcnow()
    await db.commit()


async def archive(db: AsyncSession, row: DiscoveredJob, admin: User, reason: Optional[str]) -> None:
    """Expired or closed: hide the published job. Existing applications are kept."""
    if row.status != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only published listings can be archived.")
    if row.job_id:
        job = await db.get(Job, row.job_id)
        if job:
            job.is_active = False
    row.status = "archived"
    row.reason = (reason or "").strip()[:500] or "Expired or closed."
    row.decided_by = admin.id
    row.decided_at = utcnow()
    await db.commit()
