"""Aggregate Career Discovery and Skill Intelligence numbers for admins.

Only counts leave this endpoint: no names, emails, ids or answers of any student.
"""
from collections import Counter
from typing import Dict, Iterable, List

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.api.routes.admin_metrics import Window, window_start
from app.core.database import get_db
from app.models.career_discovery import StudentCareerDiscovery
from app.models.skill_intelligence import StudentSkill, StudentTargetRole
from app.models.user import UserRole

TOP_N = 10

router = APIRouter(
    prefix="/admin/insights",
    tags=["Admin insights"],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)


class NamedCount(BaseModel):
    name: str
    count: int


class DiscoveryFunnel(BaseModel):
    started: int
    completed: int
    completion_rate: float


class AdminInsights(BaseModel):
    window: Window
    discovery: DiscoveryFunnel
    top_interests: List[NamedCount]
    top_recommended_roles: List[NamedCount]
    skill_levels: Dict[str, int]
    top_skills: List[NamedCount]
    top_target_roles: List[NamedCount]


def count_top(lists: Iterable, limit: int = TOP_N) -> List[dict]:
    """Count names across lists, merging case and spacing; the first spelling seen is shown."""
    counts: Counter = Counter()
    shown: Dict[str, str] = {}
    for items in lists:
        if not isinstance(items, list):
            continue
        for item in items:
            name = " ".join(str(item).split()) if item is not None else ""
            if not name:
                continue
            key = name.lower()
            shown.setdefault(key, name)
            counts[key] += 1
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], shown[kv[0]].lower()))
    return [{"name": shown[key], "count": count} for key, count in ranked[:limit]]


def _primary_role(recommendations) -> list:
    role = (recommendations or {}).get("primary_role") if isinstance(recommendations, dict) else None
    name = role.get("role_name") if isinstance(role, dict) else None
    return [name] if name else []


@router.get("", response_model=AdminInsights)
async def get_insights(window: Window = Query("30d"), db: AsyncSession = Depends(get_db)):
    since = window_start(window)

    def within(column):
        return [column >= since] if since is not None else []

    started_rows = (
        await db.execute(
            select(StudentCareerDiscovery.technical_interests, StudentCareerDiscovery.skill_level).where(
                *within(StudentCareerDiscovery.created_at)
            )
        )
    ).all()
    completed_rows = (
        await db.execute(
            select(StudentCareerDiscovery.recommendations).where(
                StudentCareerDiscovery.completed_at.is_not(None), *within(StudentCareerDiscovery.completed_at)
            )
        )
    ).all()
    started, completed = len(started_rows), len(completed_rows)

    levels = Counter(level for _, level in started_rows if level)

    skill_rows = (
        await db.execute(
            select(func.min(StudentSkill.skill_name), func.count(distinct(StudentSkill.user_id)).label("n"))
            .where(*within(StudentSkill.created_at))
            .group_by(StudentSkill.normalized_name)
            .order_by(func.count(distinct(StudentSkill.user_id)).desc(), func.min(StudentSkill.skill_name))
            .limit(TOP_N)
        )
    ).all()
    role_rows = (
        await db.execute(
            select(StudentTargetRole.target_role, func.count(StudentTargetRole.id))
            .where(*within(StudentTargetRole.created_at))
            .group_by(StudentTargetRole.target_role)
            .order_by(func.count(StudentTargetRole.id).desc(), StudentTargetRole.target_role)
            .limit(TOP_N)
        )
    ).all()

    return AdminInsights(
        window=window,
        discovery=DiscoveryFunnel(
            started=started,
            completed=completed,
            completion_rate=round(completed / started * 100, 1) if started else 0.0,
        ),
        top_interests=count_top(interests for interests, _ in started_rows),
        top_recommended_roles=count_top(_primary_role(rec) for (rec,) in completed_rows),
        skill_levels=dict(levels),
        top_skills=[NamedCount(name=name, count=n) for name, n in skill_rows],
        top_target_roles=[NamedCount(name=name, count=n) for name, n in role_rows],
    )
