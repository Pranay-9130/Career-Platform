import re
import time
import uuid
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func, desc, or_, true, inspect, cast, String
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import NO_VALUE

logger = logging.getLogger(__name__)

from app.core.database import get_db
from app.core.profile_links import clean_social_profile_url, normalize_profile_url
from app.models.user import User
from app.models.profile import Profile
from app.models.project import Project
from app.models.job_application import JobApplication
from app.models.project_bookmark import ProjectBookmark
from app.models.job_bookmark import JobBookmark
from app.models.resume import Resume
from app.models.notification import Notification
from app.models.job import Job
from app.models.skill_intelligence import StudentTargetRole, StudentSkill
from app.schemas.dashboard import (
    DashboardStats,
    DashboardActivity,
    DashboardRecommendation,
    DashboardRecentApplication,
    DashboardSummaryResponse,
    ReadinessCriterionItem,
    ReadinessDetails,
)
from app.schemas.profile import (
    ProfileRead,
    ProfileUpdate,
    PublicProfileRead,
    PublicProjectPreview,
)
from app.api.dependencies.auth import get_current_active_user

router = APIRouter(prefix="/users", tags=["User Profile & Workspace"])

# Path segments under /users that belong to fixed routes. A profile with one of
# these usernames could never be opened at /users/{username}.
RESERVED_USERNAMES = frozenset({"me", "public", "dashboard-summary"})

# Most projects of each kind shown on a public portfolio.
PORTFOLIO_PROJECT_LIMIT = 50

# 60-second in-memory cache for platform-wide public recommendations
_RECOMMENDATIONS_CACHE: Dict[str, Any] = {"expires_at": 0.0, "items": []}
_RECOMMENDATIONS_CACHE_TTL = 60.0

# Bounded 15-second in-memory cache for student dashboard summaries to prevent DB stampedes
_USER_DASHBOARD_CACHE: Dict[uuid.UUID, Tuple[float, Any]] = {}
_USER_DASHBOARD_CACHE_TTL = 15.0
_USER_DASHBOARD_CACHE_MAX_SIZE = 512


def invalidate_dashboard_summary_cache(user_id: Optional[uuid.UUID] = None) -> None:
    """Evict student dashboard summary cache immediately on profile or workspace mutation."""
    if user_id:
        _USER_DASHBOARD_CACHE.pop(user_id, None)
    else:
        _USER_DASHBOARD_CACHE.clear()


def calculate_profile_completion(user: User, profile: Profile) -> int:
    """
    Computes percentage (0-100) of profile completeness across 8 core dimensions.
    """
    score = 0
    # 1. Full Name (15%)
    if user.full_name and len(user.full_name.strip()) > 0:
        score += 15

    # 2. Headline (10%)
    if (profile and profile.headline) or user.headline:
        score += 10

    # 3. Bio (15%)
    if profile and profile.bio and len(profile.bio.strip()) >= 20:
        score += 15
    elif profile and profile.bio and len(profile.bio.strip()) > 0:
        score += 5

    # 4. University or Degree (15%)
    if profile and (profile.university or profile.degree):
        score += 15

    # 5. Graduation Year (10%)
    if profile and profile.graduation_year:
        score += 10

    # 6. Skills Matrix (15%)
    if profile and profile.skills and len(profile.skills) >= 3:
        score += 15
    elif profile and profile.skills and len(profile.skills) > 0:
        score += 5

    # 7. Social / Portfolio Links (10%)
    if profile and (
        clean_social_profile_url(profile.github_url, "github")
        or clean_social_profile_url(profile.linkedin_url, "linkedin")
        or profile.portfolio_url
    ):
        score += 10

    # 8. Avatar URL (10%)
    if (profile and profile.avatar_url) or user.avatar_url:
        score += 10

    return min(score, 100)


def calculate_resume_completion(resume: Resume | None) -> int:
    """
    Computes percentage (0-100) of resume completeness across standard resume sections.
    Returns 0 if no resume exists.
    """
    if not resume:
        return 0

    score = 0
    pi = resume.personal_info or {}

    # 1. Contact / Personal Info (20%)
    if pi.get("full_name") and pi.get("email"):
        score += 10
    if pi.get("phone") or pi.get("location"):
        score += 10

    # 2. Professional Summary (15%)
    if resume.summary and len(str(resume.summary).strip()) >= 20:
        score += 15
    elif resume.summary and len(str(resume.summary).strip()) > 0:
        score += 5

    # 3. Education (20%)
    edu = resume.education or []
    if isinstance(edu, list) and len(edu) > 0 and any(isinstance(e, dict) and e.get("institution") for e in edu):
        score += 20

    # 4. Experience (20%)
    exp = resume.experience or []
    if isinstance(exp, list) and len(exp) > 0 and any(isinstance(e, dict) and (e.get("role") or e.get("company")) for e in exp):
        score += 20

    # 5. Projects (15%)
    proj = resume.projects or []
    if isinstance(proj, list) and len(proj) > 0 and any(isinstance(p, dict) and p.get("name") for p in proj):
        score += 15

    # 6. Skills (10%)
    skills = resume.skills or []
    if isinstance(skills, list) and len(skills) >= 3:
        score += 10
    elif isinstance(skills, list) and len(skills) > 0:
        score += 5

    return min(score, 100)


async def get_or_create_user_profile(user: User, db: AsyncSession) -> Profile:
    """
    Retrieves or lazily initializes a student's profile with a unique username slug.
    """
    stmt = select(Profile).where(Profile.user_id == user.id)
    profile = (await db.execute(stmt)).scalar_one_or_none()
    if profile:
        return profile

    raw_name = user.email.split("@")[0].lower()
    base_username = re.sub(r"[^a-z0-9_-]", "", raw_name) or "student"
    username = base_username

    counter = 1
    while True:
        check_stmt = select(Profile).where(Profile.username == username)
        existing = (await db.execute(check_stmt)).scalar_one_or_none()
        if not existing and username not in RESERVED_USERNAMES:
            break
        username = f"{base_username}_{counter}"
        counter += 1

    profile = Profile(
        user_id=user.id,
        username=username,
        headline=user.headline or None,
        bio=None,
        avatar_url=user.avatar_url,
        university=None,
        degree=None,
        graduation_year=None,
        skills=[],
        github_url=None,
        linkedin_url=None,
        portfolio_url=None,
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.get(
    "/dashboard-summary",
    response_model=DashboardSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve personalized student dashboard metrics and activities",
)
async def get_dashboard_summary(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Aggregates high-level workspace metrics for the authenticated student,
    including project counts, resume progress, recent activity history,
    recent applications, and curated project/job recommendations.
    """
    now = datetime.now(timezone.utc)
    now_ts = time.time()

    # Fast-path: return cached student dashboard summary if within TTL
    bind = getattr(db, "bind", None) or getattr(getattr(db, "sync_session", None), "bind", None)
    is_sqlite = (bind is not None and getattr(getattr(bind, "dialect", None), "name", "") == "sqlite")
    if not is_sqlite and current_user.id in _USER_DASHBOARD_CACHE:
        cached_exp, cached_summary = _USER_DASHBOARD_CACHE[current_user.id]
        if now_ts < cached_exp:
            return cached_summary

    # 1. Project counts by actual status
    projects_count = 0
    projects_draft = 0
    projects_under_review = 0
    projects_published = 0

    # 2. Application pipeline counts
    active_applications_count = 0
    applications_applied = 0
    interviews_scheduled_count = 0
    applications_offer = 0
    applications_rejected = 0
    saved_jobs_count = 0

    # 3. Saved items & notifications
    saved_items_count = 0
    unread_notifications_count = 0

    # 4. Profile & Resume
    resume_completion = 0
    has_resume = False
    latest_resume_title = None

    # 5. Recent records
    recent_applications = []
    recent_activity = []
    recommended_opportunities = []

    try:
        # Each grouped set produces one row, including for an empty workspace.
        uid = current_user.id
        project_counts = (
            select(
                func.count().label("projects_count"),
                func.count().filter(Project.status == "Draft").label("projects_draft"),
                func.count().filter(Project.status.in_(["Submitted", "Under Review"])).label("projects_under_review"),
                func.count().filter(Project.status == "Published").label("projects_published"),
            )
            .where(Project.owner_id == uid)
            .subquery()
        )
        application_counts = (
            select(
                func.count().filter(JobApplication.status == "Applied").label("applications_applied"),
                func.count().filter(JobApplication.status == "Interviewing").label("interviews_scheduled_count"),
                func.count().filter(JobApplication.status == "Offer").label("applications_offer"),
                func.count().filter(JobApplication.status == "Rejected").label("applications_rejected"),
                func.count().filter(JobApplication.status == "Saved").label("saved_jobs_count"),
            )
            .where(JobApplication.user_id == uid)
            .subquery()
        )
        skill_counts = (
            select(
                func.count().filter(StudentSkill.is_confirmed.is_(True)).label("confirmed_skills_count"),
                func.count().filter(StudentSkill.status.in_(["Learning", "Practiced", "Completed"])).label("active_roadmap_skills"),
            )
            .where(StudentSkill.user_id == uid)
            .subquery()
        )
        stmt_counts = select(
            *project_counts.c,
            *application_counts.c,
            *skill_counts.c,
            select(func.count(ProjectBookmark.id)).where(ProjectBookmark.user_id == uid).scalar_subquery().label("project_bookmarks"),
            select(func.count(JobBookmark.id)).where(JobBookmark.user_id == uid).scalar_subquery().label("job_bookmarks"),
            select(func.count(Notification.id)).where(Notification.user_id == uid, Notification.is_read.is_(False)).scalar_subquery().label("unread_notifications"),
            select(StudentTargetRole.target_role).where(StudentTargetRole.user_id == uid).limit(1).scalar_subquery().label("target_role"),
        ).select_from(
            project_counts.join(application_counts, true()).join(skill_counts, true())
        )
        counts = (await db.execute(stmt_counts)).one()
        projects_count = counts.projects_count
        projects_draft = counts.projects_draft
        projects_under_review = counts.projects_under_review
        projects_published = counts.projects_published
        applications_applied = counts.applications_applied
        interviews_scheduled_count = counts.interviews_scheduled_count
        applications_offer = counts.applications_offer
        applications_rejected = counts.applications_rejected
        saved_jobs_count = counts.saved_jobs_count
        active_applications_count = (
            applications_applied + interviews_scheduled_count + applications_offer + applications_rejected
        )
        saved_items_count = counts.project_bookmarks + counts.job_bookmarks
        unread_notifications_count = counts.unread_notifications
        confirmed_skills_count = counts.confirmed_skills_count
        active_roadmap_skills = counts.active_roadmap_skills
        target_role_name = counts.target_role
        has_target_role = bool(target_role_name and str(target_role_name).strip())

        # D. Profile Completion (use in-memory profile if already loaded)
        profile = None
        try:
            profile = inspect(current_user).attrs.profile.loaded_value
        except Exception:
            profile = NO_VALUE
        if profile is NO_VALUE:
            stmt_prof = select(Profile).where(Profile.user_id == current_user.id)
            profile = (await db.scalars(stmt_prof)).first()
        profile_completion = calculate_profile_completion(current_user, profile) if profile else (25 if current_user.full_name else 0)

        # E. Resume Record Check & Accurate Resume Completion
        stmt_res = (
            select(Resume)
            .where(Resume.user_id == current_user.id)
            .order_by(desc(Resume.is_primary), desc(Resume.updated_at))
        )
        user_resumes = (await db.scalars(stmt_res)).all()
        user_resume = user_resumes[0] if user_resumes else None
        resume_completion = calculate_resume_completion(user_resume)
        has_resume = user_resume is not None
        latest_resume_title = user_resume.title if user_resume else None

        # F. Real Recently Applied Records (status != 'Saved')
        stmt_recent_apps = (
            select(JobApplication)
            .where(JobApplication.user_id == current_user.id, JobApplication.status != "Saved")
            .order_by(desc(JobApplication.applied_date))
            .limit(5)
        )
        recent_app_records = (await db.scalars(stmt_recent_apps)).all()
        for app in recent_app_records:
            recent_applications.append(
                DashboardRecentApplication(
                    id=str(app.id),
                    company_name=app.company_name,
                    position_title=app.position_title,
                    status=app.status,
                    applied_date=app.applied_date or now,
                    job_location=app.job_location or "Remote",
                    work_mode=app.work_mode or "Remote",
                    salary_or_stipend=app.salary_or_stipend,
                )
            )

        # G. Genuine Recent Activity Timeline
        for app in recent_app_records[:3]:
            recent_activity.append(
                DashboardActivity(
                    id=f"app-{app.id}",
                    action="Application Submitted",
                    title=f"Applied for {app.position_title} at {app.company_name}",
                    timestamp=app.applied_date or now,
                    category="application",
                    link="/applications",
                )
            )

        stmt_recent_proj = (
            select(Project)
            .where(Project.owner_id == current_user.id)
            .order_by(desc(Project.created_at))
            .limit(3)
        )
        recent_projs = (await db.scalars(stmt_recent_proj)).all()
        for proj in recent_projs:
            recent_activity.append(
                DashboardActivity(
                    id=f"proj-{proj.id}",
                    action="Project Created",
                    title=f"Showcase project '{proj.title}' ({proj.status})",
                    timestamp=proj.created_at or now,
                    category="project",
                    link="/my-projects",
                )
            )

        if user_resume:
            recent_activity.append(
                DashboardActivity(
                    id=f"resume-{user_resume.id}",
                    action="Resume Updated",
                    title=f"Resume '{user_resume.title}' updated",
                    timestamp=user_resume.updated_at or now,
                    category="resume",
                    link="/resume-builder",
                )
            )

        recent_activity.append(
            DashboardActivity(
                id=f"user-{current_user.id}",
                action="Account Registered",
                title=f"Welcome to Career Platform, {current_user.full_name}!",
                timestamp=current_user.created_at or now,
                category="account",
                link="/profile",
            )
        )

        if current_user.is_verified:
            recent_activity.append(
                DashboardActivity(
                    id=f"verified-{current_user.id}",
                    action="Security Verified",
                    title="Email identity verified. Student Workspace unlocked.",
                    timestamp=current_user.updated_at or now,
                    category="account",
                    link="/dashboard",
                )
            )

        recent_activity.sort(key=lambda x: x.timestamp, reverse=True)
        recent_activity = recent_activity[:10]

        # H. Recommendations: Active DB jobs and published showcase projects (Cached 60s)
        now_time = time.time()
        bind = getattr(db, "bind", None) or getattr(getattr(db, "sync_session", None), "bind", None)
        is_sqlite = (bind is not None and getattr(getattr(bind, "dialect", None), "name", "") == "sqlite")
        if not is_sqlite and now_time < _RECOMMENDATIONS_CACHE["expires_at"] and _RECOMMENDATIONS_CACHE["items"]:
            recommended_opportunities.extend(_RECOMMENDATIONS_CACHE["items"])
        else:
            cached_recs = []
            stmt_live_jobs = (
                select(Job)
                .where(Job.is_active == True)
                .order_by(desc(Job.is_featured), desc(Job.created_at))
                .limit(3)
            )
            live_jobs = (await db.scalars(stmt_live_jobs)).all()
            for j in live_jobs:
                cached_recs.append(
                    DashboardRecommendation(
                        id=f"job-{j.id}",
                        title=j.title,
                        organization=j.company_name,
                        category="job",
                        domain=j.domain,
                        tag=j.stipend_or_salary or j.job_type,
                        location=j.location,
                        link=f"/jobs/{j.id}",
                    )
                )

            stmt_pub_proj = (
                select(Project)
                .where(Project.status == "Published")
                .order_by(desc(Project.stars_count), desc(Project.created_at))
                .limit(3)
            )
            pub_projs = (await db.scalars(stmt_pub_proj)).all()
            for p in pub_projs:
                cached_recs.append(
                    DashboardRecommendation(
                        id=f"proj-{p.id}",
                        title=p.title,
                        organization="Community Showcase",
                        category="project",
                        domain=p.domain,
                        tag=p.difficulty,
                        location="Open Source",
                        link=f"/projects/{p.slug}",
                    )
                )
            if cached_recs:
                _RECOMMENDATIONS_CACHE["items"] = cached_recs
                _RECOMMENDATIONS_CACHE["expires_at"] = now_time + _RECOMMENDATIONS_CACHE_TTL
            recommended_opportunities.extend(cached_recs)

    except Exception as db_err:
        logger.warning("Error querying dashboard metrics from DB: %s", db_err)

    # Fallback to standard platform project guides if DB has no opportunities (e.g., test suite)
    if len(recommended_opportunities) < 2:
        fallback_guides = [
            DashboardRecommendation(
                id="guide-1",
                title="Full-Stack Career Platform Architecture",
                organization="Platform Project Guide",
                category="project",
                domain="Full Stack / React / FastAPI",
                tag="Intermediate",
                location="Remote Guide",
                link="/projects",
            ),
            DashboardRecommendation(
                id="guide-2",
                title="AI Resume Parser & ATS Matching Engine",
                organization="Platform Project Guide",
                category="project",
                domain="AI / NLP / Python",
                tag="Advanced",
                location="Open Source Guide",
                link="/projects",
            ),
        ]
        for fg in fallback_guides:
            if len(recommended_opportunities) < 4:
                recommended_opportunities.append(fg)

    # I. Transparent 5-Criterion Career Readiness Calculation (Total: 100%)
    # Email verification is optional and must not artificially penalize or inflate career readiness.
    # Base score begins strictly at 0. Every point represents verified student milestones.

    # 1. Profile Foundation (20% weight)
    prof_pts = 0
    if current_user.full_name and current_user.full_name.strip():
        prof_pts += 5
    if profile and (profile.headline or current_user.headline) and (profile.bio and len(profile.bio.strip()) >= 20):
        prof_pts += 5
    elif profile and ((profile.headline or current_user.headline) or (profile.bio and len(profile.bio.strip()) > 0)):
        prof_pts += 3
    if profile and (profile.university or profile.degree or profile.graduation_year):
        prof_pts += 5
    if profile and (
        clean_social_profile_url(profile.github_url, "github")
        or clean_social_profile_url(profile.linkedin_url, "linkedin")
        or profile.portfolio_url
    ):
        prof_pts += 5
    prof_pts = min(prof_pts, 20)

    # 2. Resume & ATS Optimization (20% weight)
    res_pts = 0
    if has_resume:
        res_pts += int((resume_completion / 100.0) * 10)
    latest_ats_score = None
    if user_resume and user_resume.personal_info:
        pi = user_resume.personal_info or {}
        latest_ats_score = pi.get("latest_ats_score")
        if latest_ats_score is None:
            latest_ats_score = pi.get("latest_health_score")

    if latest_ats_score is None and user_resumes:
        for other_res in user_resumes[1:]:
            if other_res.personal_info:
                o_pi = other_res.personal_info or {}
                s = o_pi.get("latest_ats_score")
                if s is None:
                    s = o_pi.get("latest_health_score")
                if s is not None:
                    latest_ats_score = s
                    break

    if latest_ats_score is not None:
        try:
            latest_ats_score = int(latest_ats_score)
        except (ValueError, TypeError):
            latest_ats_score = None

    if latest_ats_score is not None:
        res_pts += 10
    res_pts = min(res_pts, 20)

    # 3. Skills & Roadmap (20% weight - computed in consolidated roundtrip)
    if profile and profile.skills and confirmed_skills_count == 0:
        confirmed_skills_count = len(profile.skills)

    skills_pts = 0
    if has_target_role:
        skills_pts += 6
    if confirmed_skills_count >= 3:
        skills_pts += 8
    elif confirmed_skills_count > 0:
        skills_pts += 4
    if active_roadmap_skills > 0:
        skills_pts += 6
    skills_pts = min(skills_pts, 20)

    # 4. Practical Projects & Verification (25% weight)
    proj_pts = 0
    if projects_count > 0:
        proj_pts += 8
    if (projects_under_review + projects_published) > 0:
        proj_pts += 7
    if projects_published > 0:
        proj_pts += 10
    proj_pts = min(proj_pts, 25)

    # 5. Opportunities & Applications (15% weight)
    app_pts = 0
    if active_applications_count > 0:
        app_pts += 10
    if active_applications_count >= 2 or interviews_scheduled_count > 0:
        app_pts += 5
    app_pts = min(app_pts, 15)

    # Total Score: Strictly derived from real data
    readiness_score = prof_pts + res_pts + skills_pts + proj_pts + app_pts
    readiness_score = min(max(readiness_score, 0), 100)

    # Stage Progression (Explicit criteria)
    if readiness_score < 25:
        stage_number = 1
        readiness_stage = "Stage 1: Profile Setup"
        stage_desc = "Establish your verified identity, educational credentials, and target career role."
        next_milestone = "Complete your bio, academic credentials, and configure your target role in Skill Intelligence."
    elif readiness_score < 50:
        stage_number = 2
        readiness_stage = "Stage 2: Skill Builder"
        stage_desc = "Building core domain competencies, structured ATS resume, and active learning roadmap."
        next_milestone = "Showcase your first practical project in My Projects to advance to Stage 3."
    elif readiness_score < 75 or projects_count == 0:
        stage_number = 3
        readiness_stage = "Stage 3: Project Creator"
        stage_desc = "Developing and showcasing verified engineering artifacts and practical software systems."
        next_milestone = "Publish a verified project and run an ATS scan to achieve Stage 4: Career Ready."
    else:
        stage_number = 4
        readiness_stage = "Stage 4: Career Ready"
        stage_desc = "Industry-ready candidate with verified projects, optimized ATS profile, and active job pursuit."
        next_milestone = "Apply for target internships and practice interview questions with recruiters."

    # Dynamic Boost Score Action
    if prof_pts < 15:
        rec_link = "/profile"
        rec_label = "Complete Profile (+15 pts)"
    elif skills_pts < 14:
        rec_link = "/skill-intelligence"
        rec_label = "Configure Skills (+14 pts)"
    elif res_pts < 15:
        if not has_resume:
            rec_link = "/templates"
            rec_label = "Choose Resume Template (+10 pts)"
        else:
            rec_link = "/ats-analyzer"
            rec_label = "Scan Resume ATS (+10 pts)"
    elif proj_pts < 15:
        rec_link = "/my-projects"
        rec_label = "Submit Project (+15 pts)"
    elif app_pts < 10:
        rec_link = "/jobs"
        rec_label = "Apply for Roles (+10 pts)"
    else:
        rec_link = "/skill-intelligence"
        rec_label = "Level Up Skills"

    criteria_breakdown = [
        ReadinessCriterionItem(
            id="profile",
            name="Profile Foundation",
            weight=20,
            score=prof_pts,
            percentage=int((prof_pts / 20.0) * 100),
            status="completed" if prof_pts >= 20 else ("in_progress" if prof_pts > 0 else "not_started"),
            improvement="Add your headline, bio, university/degree, and social links in your Profile.",
            link="/profile",
        ),
        ReadinessCriterionItem(
            id="resume",
            name="Resume & ATS Optimization",
            weight=20,
            score=res_pts,
            percentage=int((res_pts / 20.0) * 100),
            status="completed" if res_pts >= 20 else ("in_progress" if res_pts > 0 else "not_started"),
            improvement="Choose an ATS-optimized template or analyze your resume in the ATS Analyzer.",
            link="/templates" if not has_resume else "/ats-analyzer",
        ),
        ReadinessCriterionItem(
            id="skills",
            name="Skill Intelligence & Roadmap",
            weight=20,
            score=skills_pts,
            percentage=int((skills_pts / 20.0) * 100),
            status="completed" if skills_pts >= 20 else ("in_progress" if skills_pts > 0 else "not_started"),
            improvement="Select your target career role, confirm your technical skills, and begin your roadmap in Skill Intelligence.",
            link="/skill-intelligence",
        ),
        ReadinessCriterionItem(
            id="projects",
            name="Practical Projects & Verification",
            weight=25,
            score=proj_pts,
            percentage=int((proj_pts / 25.0) * 100),
            status="completed" if proj_pts >= 25 else ("in_progress" if proj_pts > 0 else "not_started"),
            improvement="Create and submit a project with GitHub code repo and live preview in My Projects.",
            link="/my-projects",
        ),
        ReadinessCriterionItem(
            id="applications",
            name="Opportunities & Applications",
            weight=15,
            score=app_pts,
            percentage=int((app_pts / 15.0) * 100),
            status="completed" if app_pts >= 15 else ("in_progress" if app_pts > 0 else "not_started"),
            improvement="Explore platform internships and jobs and submit your applications to connect with recruiters.",
            link="/jobs",
        ),
    ]

    readiness_details = ReadinessDetails(
        score=readiness_score,
        stage=readiness_stage,
        stage_number=stage_number,
        stage_description=stage_desc,
        next_milestone=next_milestone,
        recommended_action_link=rec_link,
        recommended_action_label=rec_label,
        criteria=criteria_breakdown,
    )

    profile_completion = calculate_profile_completion(current_user, profile) if profile else 0

    stats = DashboardStats(
        projects_count=projects_count,
        projects_draft=projects_draft,
        projects_under_review=projects_under_review,
        projects_published=projects_published,
        profile_completion_percentage=profile_completion,
        resume_completion_percentage=resume_completion,
        ats_score=latest_ats_score,
        active_applications_count=active_applications_count,
        applications_applied=applications_applied,
        interviews_scheduled_count=interviews_scheduled_count,
        applications_offer=applications_offer,
        applications_rejected=applications_rejected,
        saved_items_count=saved_items_count,
        saved_jobs_count=saved_jobs_count,
        unread_notifications_count=unread_notifications_count,
    )

    summary_response = DashboardSummaryResponse(
        user=current_user,
        stats=stats,
        recent_activity=recent_activity,
        recommended_opportunities=recommended_opportunities,
        recent_applications=recent_applications,
        has_resume=has_resume,
        latest_resume_title=latest_resume_title,
        readiness_score=readiness_score,
        readiness_stage=readiness_stage,
        next_milestone=next_milestone,
        readiness_details=readiness_details,
    )

    if not is_sqlite:
        if len(_USER_DASHBOARD_CACHE) >= _USER_DASHBOARD_CACHE_MAX_SIZE:
            oldest_key = next(iter(_USER_DASHBOARD_CACHE))
            _USER_DASHBOARD_CACHE.pop(oldest_key, None)
        _USER_DASHBOARD_CACHE[current_user.id] = (now_ts + _USER_DASHBOARD_CACHE_TTL, summary_response)

    return summary_response


@router.get(
    "/me",
    response_model=ProfileRead,
    status_code=status.HTTP_200_OK,
    summary="Retrieve authenticated student profile and completion progress",
)
async def get_my_profile(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns the student's complete profile record including academic credentials,
    skills matrix, social links, and live completion percentage.
    """
    profile = await get_or_create_user_profile(current_user, db)
    completion = calculate_profile_completion(current_user, profile)

    return ProfileRead(
        id=profile.id,
        user_id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        username=profile.username,
        headline=profile.headline or current_user.headline,
        bio=profile.bio,
        avatar_url=profile.avatar_url or current_user.avatar_url,
        university=profile.university,
        degree=profile.degree,
        graduation_year=profile.graduation_year,
        github_url=clean_social_profile_url(profile.github_url, "github"),
        linkedin_url=clean_social_profile_url(profile.linkedin_url, "linkedin"),
        portfolio_url=normalize_profile_url(profile.portfolio_url),
        skills=profile.skills or [],
        is_verified=current_user.is_verified,
        completion_percentage=completion,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.put(
    "/me",
    response_model=ProfileRead,
    status_code=status.HTTP_200_OK,
    summary="Update authenticated student profile",
)
async def update_my_profile(
    update_data: ProfileUpdate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Updates the authenticated student's profile details.
    Validates username uniqueness and synchronizes full_name, headline, and avatar_url.
    """
    profile = await get_or_create_user_profile(current_user, db)

    # Validate username uniqueness if changed
    if update_data.username and update_data.username != profile.username:
        normalized_username = update_data.username.strip().lower()
        if normalized_username in RESERVED_USERNAMES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Username '{update_data.username}' is reserved. Please choose another.",
            )
        check_stmt = (
            select(Profile)
            .where(Profile.username == normalized_username)
            .where(Profile.id != profile.id)
        )
        existing = (await db.execute(check_stmt)).scalar_one_or_none()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Username '{update_data.username}' is already taken. Please choose another.",
            )
        profile.username = normalized_username

    # Update full_name on User model
    if update_data.full_name is not None:
        trimmed_name = update_data.full_name.strip()
        if len(trimmed_name) >= 2:
            current_user.full_name = trimmed_name

    # Update headline & avatar_url across both models
    if update_data.headline is not None:
        profile.headline = update_data.headline.strip() if update_data.headline else None
        current_user.headline = profile.headline

    if update_data.avatar_url is not None:
        profile.avatar_url = update_data.avatar_url.strip() if update_data.avatar_url else None
        current_user.avatar_url = profile.avatar_url

    # Update academic & professional fields
    if update_data.bio is not None:
        profile.bio = update_data.bio.strip() if update_data.bio else None

    if update_data.university is not None:
        profile.university = update_data.university.strip() if update_data.university else None

    if update_data.degree is not None:
        profile.degree = update_data.degree.strip() if update_data.degree else None

    if update_data.graduation_year is not None:
        profile.graduation_year = update_data.graduation_year

    if update_data.github_url is not None:
        profile.github_url = clean_social_profile_url(update_data.github_url, "github")

    if update_data.linkedin_url is not None:
        profile.linkedin_url = clean_social_profile_url(update_data.linkedin_url, "linkedin")

    if update_data.portfolio_url is not None:
        profile.portfolio_url = normalize_profile_url(update_data.portfolio_url)

    if update_data.skills is not None:
        # Deduplicate and trim skills
        cleaned_skills = []
        for s in update_data.skills:
            if isinstance(s, str) and s.strip() and s.strip() not in cleaned_skills:
                cleaned_skills.append(s.strip())
        profile.skills = cleaned_skills

    await db.commit()
    await db.refresh(profile)
    await db.refresh(current_user)
    invalidate_dashboard_summary_cache(current_user.id)

    completion = calculate_profile_completion(current_user, profile)

    return ProfileRead(
        id=profile.id,
        user_id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        username=profile.username,
        headline=profile.headline or current_user.headline,
        bio=profile.bio,
        avatar_url=profile.avatar_url or current_user.avatar_url,
        university=profile.university,
        degree=profile.degree,
        graduation_year=profile.graduation_year,
        github_url=clean_social_profile_url(profile.github_url, "github"),
        linkedin_url=clean_social_profile_url(profile.linkedin_url, "linkedin"),
        portfolio_url=normalize_profile_url(profile.portfolio_url),
        skills=profile.skills or [],
        is_verified=current_user.is_verified,
        completion_percentage=completion,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.get(
    "/public/{username}",
    response_model=PublicProfileRead,
    status_code=status.HTTP_200_OK,
    summary="Retrieve public student profile by username (alias)",
)
@router.get(
    "/{username}",
    response_model=PublicProfileRead,
    status_code=status.HTTP_200_OK,
    summary="Retrieve public student portfolio profile by username",
)
async def get_public_profile(
    username: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Returns public student profile and showcased project portfolio for the given username or identifier.
    """
    clean_identifier = (username or "").strip().strip("/").lstrip("@")
    if not clean_identifier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile identifier must not be empty.",
        )

    profile = None
    # 1. Direct case-insensitive username match
    stmt = select(Profile).where(func.lower(Profile.username) == clean_identifier.lower())
    profile = (await db.execute(stmt)).scalar_one_or_none()

    # 2. Fallback: check if identifier is a valid UUID (User.id or Profile.id or Profile.user_id)
    if not profile:
        try:
            parsed_uuid = uuid.UUID(clean_identifier)
            stmt_uuid = select(Profile).where(
                or_(Profile.user_id == parsed_uuid, Profile.id == parsed_uuid)
            )
            profile = (await db.execute(stmt_uuid)).scalar_one_or_none()
            if not profile:
                u_stmt = select(User).where(User.id == parsed_uuid)
                u = (await db.execute(u_stmt)).scalar_one_or_none()
                if u:
                    profile = await get_or_create_user_profile(u, db)
        except (ValueError, AttributeError):
            pass

    # 3. Fallback: email local part (the part before "@"). Full email addresses
    # are never accepted here, so this public endpoint cannot be used to test
    # whether an address is registered. LIKE wildcards are escaped, and an
    # ambiguous prefix shared by several accounts resolves to nothing.
    if not profile and "@" not in clean_identifier:
        u_stmt = select(User).where(
            func.lower(User.email).startswith(clean_identifier.lower() + "@", autoescape=True)
        ).limit(2)
        matches = (await db.execute(u_stmt)).scalars().all()
        if len(matches) == 1:
            profile = await get_or_create_user_profile(matches[0], db)

    # 4. Fallback: check by full name matching (alphanumeric normalized).
    # Narrow candidates in SQL first instead of loading every user per request.
    if not profile:
        normalized_target = re.sub(r"[^a-z0-9]", "", clean_identifier.lower())
        if len(normalized_target) >= 3:
            all_users_stmt = (
                select(User)
                .where(
                    User.is_active.is_(True),
                    func.lower(User.full_name).startswith(normalized_target[0], autoescape=True),
                )
                .limit(500)
            )
            all_users = (await db.execute(all_users_stmt)).scalars().all()
            for cand in all_users:
                cand_name = re.sub(r"[^a-z0-9]", "", (cand.full_name or "").lower())
                if cand_name and cand_name == normalized_target:
                    profile = await get_or_create_user_profile(cand, db)
                    break

    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Student profile with username '{username}' was not found.",
        )

    user_stmt = select(User).where(User.id == profile.user_id)
    user = (await db.execute(user_stmt)).scalar_one_or_none()

    if user and not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This student portfolio is currently inactive.",
        )

    # 1. Projects authored by user (published only)
    stmt_authored = (
        select(Project)
        .where(Project.owner_id == profile.user_id)
        .where(Project.status == "Published")
        .order_by(Project.created_at.desc())
        .limit(PORTFOLIO_PROJECT_LIMIT)
    )
    authored_projects = (await db.execute(stmt_authored)).scalars().all()

    # 2. Projects that credit this profile's username as a contributor (published
    # only, non-owned). SQL narrows to projects whose contributor JSON mentions the
    # username; the exact profile_username match happens below.
    username_lower = (profile.username or "").strip().lower()
    other_projects = []
    if username_lower:
        stmt_other = (
            select(Project)
            .where(Project.owner_id != profile.user_id)
            .where(Project.status == "Published")
            .where(func.lower(cast(Project.contributors, String)).contains(username_lower, autoescape=True))
            .order_by(Project.created_at.desc())
            .limit(PORTFOLIO_PROJECT_LIMIT)
        )
        other_projects = (await db.execute(stmt_other)).scalars().all()

    projects_list = []
    total_stars = 0
    total_views = 0

    # Process authored projects
    for p in authored_projects:
        stars = p.stars_count or 0
        views = p.views_count or 0
        total_stars += stars
        total_views += views
        desc_text = getattr(p, "short_description", "") or getattr(p, "problem_statement", "") or ""
        projects_list.append(
            PublicProjectPreview(
                id=p.id,
                slug=p.slug,
                title=p.title or "Untitled Project",
                description=desc_text,
                domain=p.domain,
                difficulty=p.difficulty,
                tech_stack=p.tech_stack or [],
                github_url=p.github_url,
                demo_url=p.live_demo_url,
                is_featured=True,
                role="Lead Author",
                views_count=views,
                stars_count=stars,
            )
        )

    # Process co-authored projects. Only a contributor entry linked to this exact
    # profile username counts; free-text names or typed GitHub handles could
    # belong to anyone.
    for p in other_projects:
        if not p.contributors or not isinstance(p.contributors, list):
            continue
        matched_role = None
        for c in p.contributors:
            if not isinstance(c, dict):
                continue
            c_profile = str(c.get("profile_username") or "").strip().lower()
            if c_profile and c_profile == username_lower:
                matched_role = str(c.get("role") or "Co-Author")
                break

        if matched_role:
            stars = p.stars_count or 0
            views = p.views_count or 0
            total_stars += stars
            total_views += views
            desc_text = getattr(p, "short_description", "") or getattr(p, "problem_statement", "") or ""
            projects_list.append(
                PublicProjectPreview(
                    id=p.id,
                    slug=p.slug,
                    title=p.title or "Untitled Project",
                    description=desc_text,
                    domain=p.domain,
                    difficulty=p.difficulty,
                    tech_stack=p.tech_stack or [],
                    github_url=p.github_url,
                    demo_url=p.live_demo_url,
                    is_featured=False,
                    role=matched_role,
                    views_count=views,
                    stars_count=stars,
                )
            )

    return PublicProfileRead(
        username=profile.username,
        full_name=user.full_name if user and user.full_name else (profile.username or "Student"),
        headline=profile.headline or (user.headline if user else None),
        bio=profile.bio,
        avatar_url=profile.avatar_url or (user.avatar_url if user else None),
        university=profile.university,
        degree=profile.degree,
        graduation_year=profile.graduation_year,
        github_url=clean_social_profile_url(profile.github_url, "github"),
        linkedin_url=clean_social_profile_url(profile.linkedin_url, "linkedin"),
        portfolio_url=normalize_profile_url(profile.portfolio_url),
        skills=profile.skills or [],
        is_verified=user.is_verified if user else False,
        projects_count=len(projects_list),
        total_stars_count=total_stars,
        total_views_count=total_views,
        projects=projects_list,
    )
