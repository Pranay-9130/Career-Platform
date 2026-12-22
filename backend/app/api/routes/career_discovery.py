from collections import Counter
from datetime import datetime, timezone
import logging
from uuid import uuid4
from typing import Dict, Any, Optional, List, Literal
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.core.database import get_db
from app.api.dependencies.auth import get_current_active_user
from app.models.user import User
from app.models.profile import Profile
from app.services.career_discovery_service import CareerDiscoveryService, QUESTION_BANK, build_assessment, interest_domains, score_roles, sync_confirmed_role, shuffled, CAREER_CHALLENGES, PRIMARY_DOMAIN
from app.models.career_discovery import CareerAssessmentArchive
from app.models.skill_intelligence import StudentTargetRole
from app.services.career_roles import keep_career_roles_fresh


# Role matches read the admin-managed role catalog, so keep it current like Skill Intelligence does.
router = APIRouter(
    prefix="/career-discovery",
    tags=["Career Discovery"],
    dependencies=[Depends(keep_career_roles_fresh)],
)


class QuestionnaireSaveRequest(BaseModel):
    current_step: Optional[int] = None
    education_info: Optional[Dict[str, Any]] = None
    technical_interests: Optional[List[str]] = None
    skill_level: Optional[str] = None
    self_reported_skills: Optional[List[str]] = None
    career_goals: Optional[Dict[str, Any]] = None
    learning_preferences: Optional[Dict[str, Any]] = None


class AssessmentSubmitRequest(BaseModel):
    answers: Dict[str, str]
    session_id: Optional[str] = None


class SaveAnswerRequest(BaseModel):
    question_id: str
    answer_option: str
    session_id: Optional[str] = None


class RoadmapUpdateRequest(BaseModel):
    stage_id: int
    status: Literal["pending", "in_progress", "completed"]


def _public_item(item):
    return {k: v for k, v in item.items() if k not in ("correct_option", "explanation")}


def _check_session(discovery, session_id):
    if discovery.assessment_session and session_id != discovery.assessment_session:
        raise HTTPException(409, "Assessment session changed. Reload your saved progress.")


def _validate_answers(questions, answers):
    options = {q["id"]: {o["id"] for o in q["options"]} | {"U"} for q in questions}
    if any(key not in options or value not in options[key] for key, value in answers.items()):
        raise HTTPException(422, "An answer does not belong to this assessment.")


async def _lock_account(db, user):
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())


@router.get("", response_model=Dict[str, Any])
async def get_career_discovery_status(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Returns the student's current Career Discovery status, questionnaire progress,
    assessment state, and roadmap (pre-filling education/skills from profile if not yet started).
    """
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    result = discovery.to_dict()

    # If education_info is empty, attempt to pre-fill from user profile
    if not result.get("education_info") or not result["education_info"].get("college_name"):
        profile_stmt = select(Profile).where(Profile.user_id == current_user.id)
        profile = (await db.scalars(profile_stmt)).first()
        if profile:
            result["education_info"] = {
                "college_name": profile.university or "",
                "degree": profile.degree or "",
                "branch": "",
                "current_year": "",
                "graduation_year": profile.graduation_year,
            }

    from app.models.placement_profile import PlacementProfile
    placement = (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == current_user.id))).scalar_one_or_none()
    if placement:
        education = result["education_info"]
        for field in ("degree", "branch", "graduation_year"):
            if not education.get(field) and getattr(placement, field):
                education[field] = getattr(placement, field)
    return result


@router.post("/save-progress", response_model=Dict[str, Any])
async def save_discovery_progress(
    payload: QuestionnaireSaveRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Saves partial or completed questionnaire steps (1-5).
    """
    await _lock_account(db, current_user)
    existing = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    if existing.status == "completed":
        raise HTTPException(409, "Resume or retake your existing assessment before changing questionnaire answers.")
    data = payload.model_dump(exclude_unset=True)
    if existing.status == "assessment_ready":
        new_interests = data.get("technical_interests")
        if new_interests is not None and list(new_interests) != list(existing.technical_interests or []):
            if existing.assessment_questions:
                db.add(CareerAssessmentArchive(user_id=current_user.id, kind="assessment", snapshot=existing.to_dict()))
            existing.assessment_session = None
            existing.assessment_keys = None
            existing.assessment_questions = None
            existing.assessment_answers = None
            existing.assessment_score = None
            existing.assessment_total = None
            existing.assessment_result = None
            existing.status = "questionnaire_in_progress"
    discovery = await CareerDiscoveryService.save_questionnaire_progress(
        db=db,
        user_id=current_user.id,
        data=data,
    )
    return discovery.to_dict()


@router.post("/save-answer", response_model=Dict[str, Any])
async def save_assessment_answer(
    payload: SaveAnswerRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Saves an individual assessment answer incrementally so page refresh
    restores student progress reliably without loss.
    """
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    _check_session(discovery, payload.session_id)
    if discovery.status != "assessment_ready":
        raise HTTPException(409, "There is no active assessment.")
    questions = list(discovery.assessment_questions or [])
    answer = payload.answer_option.strip().upper()
    _validate_answers(questions, {payload.question_id: answer})
    answers = dict(discovery.assessment_answers or {})
    first_answer = payload.question_id not in answers
    answers[payload.question_id] = answer
    discovery.assessment_answers = answers
    keys = dict(discovery.assessment_keys or {})
    item = keys.get(payload.question_id)
    if first_answer and item and discovery.assessment_version == "2.0" and len(questions) < 20:
        domain = item["domain"]
        correct = sum(answers.get(qid) == q["correct_option"] for qid, q in keys.items() if q["domain"] == domain and qid in answers)
        difficulty = "intermediate" if correct >= 2 else "beginner"
        if answer != item["correct_option"] or correct >= 2:
            next_item = next((q for q in QUESTION_BANK if q["domain"] == domain and q["difficulty"] == difficulty and q["id"] not in keys), None)
            if next_item:
                next_item = shuffled(next_item)
                keys[next_item["id"]] = next_item
                questions.append(_public_item(next_item))
                discovery.assessment_questions = questions
                discovery.assessment_keys = keys
    await db.commit()
    return {"status": "saved", "answers": answers, "questions": questions}


@router.post("/generate-assessment", response_model=Dict[str, Any])
async def generate_assessment(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Generates 5-7 indicative assessment questions tailored to the student's
    selected technical domains and declared skill level.
    """
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    interests = discovery.technical_interests or []
    primary_domains = []
    for interest in interests[:3]:
        for domain in sorted(interest_domains(interest)):
            if domain not in primary_domains:
                primary_domains.append(domain)
    domain_counts = Counter(q["domain"] for q in QUESTION_BANK)
    sparse_domains = [d for d in primary_domains if domain_counts.get(d, 0) < 2]

    if discovery.status == "assessment_ready" and discovery.assessment_questions:
        questions = discovery.assessment_questions
    else:
        last = (await db.execute(select(CareerAssessmentArchive).where(
            CareerAssessmentArchive.user_id == current_user.id, CareerAssessmentArchive.kind == "assessment"
        ).order_by(CareerAssessmentArchive.created_at.desc()).limit(1))).scalar_one_or_none()
        previous = [q["id"] for q in last.snapshot.get("assessment_questions", [])] if last else []
        session = str(uuid4())
        items = build_assessment(interests, session, previous)
        if len(items) < 5:
            raise HTTPException(
                422,
                "Not enough reviewed questions are available for your selected interests right now. Please choose another interest or select 'Not sure yet'.",
            )
        questions = [_public_item(item) for item in items]
        discovery.assessment_questions = questions
        discovery.assessment_keys = {item["id"]: item for item in items}
        discovery.assessment_session = session
        discovery.assessment_version = "2.0"
        discovery.assessment_answers = {}
        discovery.status = "assessment_ready"
        discovery.current_step = 6
        await db.commit()
    response: Dict[str, Any] = {
        "status": discovery.status,
        "questions": questions,
        "total_questions": len(questions),
        "session_id": discovery.assessment_session,
        "disclaimer": "Indicative guidance. Reviewed bank items may repeat when alternatives are limited.",
    }
    if sparse_domains:
        response["sparse_domains"] = sparse_domains
        response["coverage_notice"] = (
            f"Limited questions are currently available for {', '.join(sparse_domains)}. "
            "We included a broader mix of related questions so you can still complete your assessment."
        )
    return response


@router.post("/submit-assessment", response_model=Dict[str, Any])
async def submit_assessment(
    payload: AssessmentSubmitRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Submits student's answers, evaluates competency, generates recommendations,
    and produces a 7-stage actionable career roadmap.
    """
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    _check_session(discovery, payload.session_id)
    if discovery.status == "completed":
        return discovery.to_dict()
    questions = discovery.assessment_questions or []
    if discovery.status != "assessment_ready" or not questions:
        raise HTTPException(409, "Start an assessment first.")
    answers = dict(discovery.assessment_answers or {})
    answers.update(payload.answers or {})
    _validate_answers(questions, answers)
    if set(answers) != {q["id"] for q in questions}:
        raise HTTPException(422, "Answer every question or choose I don't know yet.")
    eval_result = CareerDiscoveryService.evaluate_assessment(questions, answers, discovery.assessment_keys)

    # Persist the evaluation result FIRST so it is guaranteed to be saved
    discovery.assessment_answers = answers
    discovery.assessment_score = eval_result["score"]
    discovery.assessment_total = len(questions)
    discovery.assessment_result = eval_result

    pref = (await db.execute(select(StudentTargetRole).where(StudentTargetRole.user_id == current_user.id))).scalar_one_or_none()
    selected = pref.target_role if pref and pref.target_role in {role["role_name"] for role in score_roles(discovery.to_dict())} else None
    data = {**discovery.to_dict(), "selected_role": selected}
    try:
        recommendations = await CareerDiscoveryService.generate_recommendations(data, db)
    except Exception as rec_err:
        logging.getLogger("uvicorn.error").warning("Career recommendations unavailable; using curated fallback: %s", rec_err)
        recommendations = CareerDiscoveryService.get_fallback_recommendations(data)
    if selected:
        recommendations["selected_role"] = selected

    discovery.recommendations = recommendations
    discovery.roadmap_progress = recommendations.get("roadmap", [])
    discovery.status = "completed"
    discovery.completed_at = datetime.now(timezone.utc)

    try:
        await db.commit()
        await db.refresh(discovery)
    except Exception as rec_commit_err:
        await db.rollback()
        logging.getLogger("uvicorn.error").error("Failed to commit career roadmap: %s", rec_commit_err, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Your assessment was completed, but we couldn't generate your roadmap yet. Please retry."
        )

    return discovery.to_dict()


@router.post("/generate-roadmap", response_model=Dict[str, Any])
async def generate_career_roadmap(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Generates or regenerates the personalized career roadmap from saved assessment results.
    """
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    if discovery.status != "completed" and not discovery.assessment_result:
        raise HTTPException(409, "Complete an assessment first.")
    previous = discovery.recommendations or {}
    selected = previous.get("selected_role")
    data = {**discovery.to_dict(), "selected_role": selected}
    try:
        recommendations = await CareerDiscoveryService.generate_recommendations(
            discovery_data=data,
            db=db,
        )
    except Exception as rec_err:
        logging.getLogger("uvicorn.error").warning("generate_career_roadmap fallback: %s", rec_err)
        recommendations = CareerDiscoveryService.get_fallback_recommendations(data)

    if selected:
        recommendations["selected_role"] = selected
    statuses = {s["stage_id"]: s["status"] for s in discovery.roadmap_progress or []}
    for stage in recommendations["roadmap"]:
        stage["status"] = statuses.get(stage["stage_id"], stage["status"])
    discovery.recommendations = recommendations
    discovery.roadmap_progress = recommendations.get("roadmap", [])
    discovery.status = "completed"
    discovery.completed_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(discovery)
    return discovery.to_dict()


@router.post("/update-roadmap", response_model=Dict[str, Any])
async def update_roadmap_stage(
    payload: RoadmapUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Updates the completion status of a stage in the 7-stage career roadmap.
    """
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    # Copy each stage so the JSON column gets a new value SQLAlchemy can detect.
    roadmap = [dict(item) for item in (discovery.roadmap_progress or [])]

    updated = False
    for item in roadmap:
        if item.get("stage_id") == payload.stage_id:
            item["status"] = payload.status
            updated = True
            break

    if updated:
        discovery.roadmap_progress = roadmap
        await db.commit()
        await db.refresh(discovery)

    return {"status": "success", "roadmap": discovery.roadmap_progress}


@router.post("/reset", response_model=Dict[str, Any])
async def reset_career_discovery(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Resets the discovery process so the student can re-take the questionnaire and assessment.
    """
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    if discovery.assessment_questions:
        db.add(CareerAssessmentArchive(user_id=current_user.id, kind="assessment", snapshot=discovery.to_dict()))
    discovery.assessment_session = None
    discovery.assessment_keys = None
    discovery.status = "not_started"
    discovery.current_step = 1
    discovery.assessment_questions = None
    discovery.assessment_answers = None
    discovery.assessment_score = None
    discovery.assessment_total = None
    discovery.assessment_result = None
    discovery.recommendations = None
    discovery.roadmap_progress = None
    discovery.completed_at = None

    await db.commit()
    await db.refresh(discovery)
    return discovery.to_dict()


@router.get("/summary", response_model=Dict[str, Any])
async def get_career_discovery_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """
    Lightweight summary for student dashboard:
    - Whether discovery is completed
    - Primary recommended career role
    - Match percentage
    - Next roadmap action
    - Count of matched verified job opportunities
    """
    # Admins do not receive student discovery summary
    if current_user.role == "ADMIN":
        return {"show_card": False}

    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)

    if discovery.status != "completed":
        return {
            "show_card": True,
            "is_completed": False,
            "status": discovery.status,
            "current_step": discovery.current_step,
        }

    recs = discovery.recommendations or {}
    primary_role = recs.get("primary_role") or {}
    top_roles = recs.get("top_roles") or []
    roadmap = discovery.roadmap_progress or []
    next_stage = next((s for s in roadmap if s.get("status") != "completed"), None)
    matched_jobs = recs.get("matched_jobs") or []

    recommended_roles = [r.get("role_name") for r in top_roles if r.get("role_name")]
    if not recommended_roles and primary_role.get("role_name"):
        recommended_roles = [primary_role.get("role_name")]

    strengths = primary_role.get("matched_skills") or discovery.self_reported_skills or []
    missing_skills = primary_role.get("missing_skills") or []

    return {
        "show_card": True,
        "is_completed": True,
        "primary_role": primary_role.get("role_name"),
        "match_percentage": primary_role.get("match_percentage"),
        "strengths": strengths[:4],
        "missing_skills": missing_skills[:4],
        "skill_gaps": missing_skills[:4],
        "recommended_roles": recommended_roles[:3],
        "next_stage": next_stage,
        "matched_jobs_count": len(matched_jobs),
        "completed_at": discovery.completed_at.isoformat() if discovery.completed_at else None,
    }


class RoleSelection(BaseModel):
    role_name: str


@router.post("/select-role")
async def select_role(payload: RoleSelection, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_active_user)):
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    roles = score_roles(discovery.to_dict())
    if payload.role_name not in {role["role_name"] for role in roles}:
        raise HTTPException(422, "Choose an available career.")
    pref = (await db.execute(select(StudentTargetRole).where(StudentTargetRole.user_id == current_user.id))).scalar_one_or_none()
    if discovery.status != "completed":
        raise HTTPException(409, "Complete your career assessment first.")
    await sync_confirmed_role(db, current_user.id, payload.role_name)
    if pref:
        pref.target_role = payload.role_name
    else:
        db.add(StudentTargetRole(user_id=current_user.id, target_role=payload.role_name))
    await db.commit()
    return discovery.to_dict()


@router.get("/history")
async def assessment_history(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_active_user)):
    rows = (await db.execute(select(CareerAssessmentArchive).where(CareerAssessmentArchive.user_id == current_user.id)
        .order_by(CareerAssessmentArchive.created_at.desc()).limit(20))).scalars()
    return [{"kind": row.kind, "date": row.created_at, "result": row.snapshot.get("assessment_result"),
             "recommendations": row.snapshot.get("recommendations")} for row in rows]


def career_challenge(role):
    domain = PRIMARY_DOMAIN.get(role.lower())
    if domain == "Web Development":
        domain = "Frontend Development"
    item = CAREER_CHALLENGES.get(domain)
    if not item:
        raise HTTPException(404, "No reviewed challenge is available for this role.")
    return item


@router.get("/challenge")
async def get_challenge(role: str, current_user: User = Depends(get_current_active_user)):
    return _public_item(career_challenge(role))


class ChallengeAnswer(BaseModel):
    role: str
    answer: Literal["A", "B", "C", "D", "U"]
    enjoyed: Optional[bool] = None


@router.post("/challenge")
async def answer_challenge(body: ChallengeAnswer, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_active_user)):
    await _lock_account(db, current_user)
    discovery = await CareerDiscoveryService.get_or_create_discovery(db, current_user.id)
    if discovery.status != "completed":
        raise HTTPException(409, "Complete the career assessment first.")
    item = career_challenge(body.role)
    role_names = {role["role_name"] for role in score_roles(discovery.to_dict())}
    if body.role not in role_names:
        raise HTTPException(422, "Choose an available role.")
    results = dict(discovery.challenge_results or {})
    if body.role not in results:
        results[body.role] = {"item_id": item["id"], "version": 1, "answer": body.answer,
            "correct": body.answer == item["correct_option"], "enjoyed": body.enjoyed, "explanation": item["explanation"]}
        discovery.challenge_results = results
        previous = discovery.recommendations or {}
        selected = previous.get("selected_role")
        recommendations = await CareerDiscoveryService.generate_recommendations({**discovery.to_dict(), "selected_role": selected}, db)
        if selected:
            recommendations["selected_role"] = selected
        discovery.recommendations = recommendations
        await db.commit()
    return {"challenge": results[body.role], "discovery": discovery.to_dict()}
