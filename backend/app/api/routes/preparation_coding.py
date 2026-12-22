"""Coding exercises graded by the separately deployed execution worker."""
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_active_user
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limiter import account_rate_limiter
from app.models.preparation_practice import CodingPracticeResult
from app.models.user import User
from app.services.platform_settings import load_settings

router = APIRouter(prefix="/placement-preparation/coding", tags=["Coding Practice"])

EXERCISES = {
    "sum-integers": {
        "title": "Sum two integers", "description": "Read two whitespace-separated integers from standard input and print their sum.",
        "examples": [{"stdin": "2 3\n", "expected": "5"}, {"stdin": "-2 9\n", "expected": "7"}],
        "hidden": [{"stdin": "-12 -9\n", "expected": "-21"}, {"stdin": "0 0\n", "expected": "0"}],
    },
    "maximum": {
        "title": "Largest of three", "description": "Read three whitespace-separated integers and print the largest.",
        "examples": [{"stdin": "2 3 1\n", "expected": "3"}, {"stdin": "-2 -5 -1\n", "expected": "-1"}],
        "hidden": [{"stdin": "8 8 2\n", "expected": "8"}, {"stdin": "0 -2 0\n", "expected": "0"}],
    },
    "count-vowels": {
        "title": "Count vowels", "description": "Read one line and print the number of English vowels (a, e, i, o, u), ignoring case.",
        "examples": [{"stdin": "Hello\n", "expected": "2"}, {"stdin": "SKY\n", "expected": "0"}],
        "hidden": [{"stdin": "AEIOU a\n", "expected": "6"}, {"stdin": "123\n", "expected": "0"}],
    },
    "reverse-word": {
        "title": "Reverse a word", "description": "Read one ASCII word and print its characters in reverse order.",
        "examples": [{"stdin": "hello\n", "expected": "olleh"}, {"stdin": "a\n", "expected": "a"}],
        "hidden": [{"stdin": "level\n", "expected": "level"}, {"stdin": "code123\n", "expected": "321edoc"}],
    },
}

LANGUAGES = ["python", "javascript", "java", "c", "cpp"]


async def enabled(db):
    flags = await load_settings(db)
    return bool(flags.interactive_preparation and flags.isolated_coding_practice and
                settings.CODING_RUNNER_URL and settings.CODING_RUNNER_TOKEN)


@router.get("")
async def catalog(user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    if not await enabled(db):
        return {"enabled": False, "exercises": [], "languages": [], "history": []}
    history = (await db.execute(select(CodingPracticeResult).where(CodingPracticeResult.user_id == user.id)
        .order_by(CodingPracticeResult.created_at.desc()).limit(30))).scalars().all()
    return {"enabled": True, "languages": LANGUAGES,
        "exercises": [{"id": key, **{k: v for k, v in item.items() if k != "hidden"}} for key, item in EXERCISES.items()],
        "history": [{"exercise_id": row.exercise_id, "language": row.language, "passed": row.passed,
                     "total": row.total, "created_at": row.created_at} for row in history]}


class Submission(BaseModel):
    language: Literal["python", "javascript", "java", "c", "cpp"]
    code: str = Field(min_length=1, max_length=12000)


class CaseOutcome(BaseModel):
    status: Literal["completed", "compile_error", "runtime_error", "timeout", "output_limit"]
    passed: bool


class RunnerResponse(BaseModel):
    cases: list[CaseOutcome]


@router.post("/{exercise_id}/submit")
async def submit(exercise_id: str, body: Submission, user: User = Depends(get_current_active_user), db: AsyncSession = Depends(get_db)):
    if not await enabled(db):
        raise HTTPException(503, "Isolated coding execution is unavailable.")
    exercise = EXERCISES.get(exercise_id)
    if not exercise:
        raise HTTPException(404, "Exercise not found.")
    account_rate_limiter.check_key(f"coding:{user.id}")
    cases = [*exercise["examples"], *exercise["hidden"]]
    # Prevent a single learner from opening multiple concurrent work requests.
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(55, connect=5), follow_redirects=False) as client:
            response = await client.post(settings.CODING_RUNNER_URL.rstrip("/") + "/execute",
                headers={"Authorization": f"Bearer {settings.CODING_RUNNER_TOKEN}"},
                json={"language": body.language, "code": body.code, "cases": cases})
            response.raise_for_status()
            result = RunnerResponse.model_validate(response.json()).cases
        if len(result) != len(cases) or any(case.passed and case.status != "completed" for case in result):
            raise ValueError("Malformed runner results")
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, "Execution worker unavailable. Try again later.") from None
    outcomes = [{"index": index + 1, "visible": index < len(exercise["examples"]),
                 "status": case.status, "passed": case.passed} for index, case in enumerate(result)]
    passed = sum(case.passed for case in result)
    db.add(CodingPracticeResult(user_id=user.id, exercise_id=exercise_id, language=body.language,
        passed=passed, total=len(result), outcomes=outcomes))
    await db.commit()
    return {"passed": passed, "total": len(result), "cases": outcomes}
