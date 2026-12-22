from fastapi import APIRouter
from app.api.routes.health import router as health_router
from app.api.routes.contact import router as contact_router
from app.api.routes.auth import router as auth_router
from app.api.routes.users import router as users_router
from app.api.routes.projects import router as projects_router
from app.api.routes.admin import router as admin_router
from app.api.routes.jobs import router as jobs_router
from app.api.routes.applications import router as applications_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.admin_tools import router as admin_tools_router
from app.api.routes.ats_history import router as ats_history_router
from app.api.routes.email_preferences import router as email_preferences_router
from app.api.routes.resumes import router as resumes_router
from app.api.routes.resume_builder import router as resume_builder_router
from app.api.routes.seo import router as seo_router
from app.api.routes.skill_intelligence import router as skill_intelligence_router
from app.api.routes.placement_preparation import router as placement_preparation_router
from app.api.routes.admin_placement_preparation import router as admin_placement_preparation_router
from app.api.routes.download import router as download_router
from app.api.routes.career_discovery import router as career_discovery_router
from app.api.routes.institutions import (
    router as institutions_router,
    admin_router as admin_institutions_router,
)
from app.api.routes.placement_profile import (
    router as placement_profile_router,
    campus_router,
)
from app.api.routes.campus_drives import router as campus_drives_router
from app.api.routes.mock_tests import router as mock_tests_router
from app.api.routes.college_requests import (
    router as college_requests_router,
    admin_router as admin_college_requests_router,
)
from app.api.routes.marketplace import (
    router as marketplace_router,
    admin_router as admin_marketplace_router,
)
from app.api.routes.announcements import (
    router as announcements_router,
    admin_router as admin_announcements_router,
)

from app.api.routes.project_reports import admin_router as admin_project_reports_router
from app.api.routes.admin_metrics import router as admin_metrics_router
from app.api.routes.admin_users import router as admin_users_router
from app.api.routes.admin_project_catalog import router as admin_project_catalog_router
from app.api.routes.platform_settings import admin_router as admin_settings_router, router as settings_router
from app.api.routes.admin_monitoring import router as admin_monitoring_router
from app.api.routes.survival_kit import router as survival_kit_router
from app.api.routes.admin_insights import router as admin_insights_router
from app.api.routes.admin_email_templates import router as admin_email_templates_router
from app.api.routes.admin_job_applicants import router as admin_job_applicants_router
from app.api.routes.admin_job_discovery import router as admin_job_discovery_router
from app.api.routes.admin_career_roles import router as admin_career_roles_router
from app.api.routes.project_reports import router as project_reports_router
api_router = APIRouter(prefix="/api")
api_router.include_router(health_router)
api_router.include_router(contact_router)
api_router.include_router(auth_router)
api_router.include_router(email_preferences_router)
api_router.include_router(users_router)
api_router.include_router(project_reports_router)
api_router.include_router(admin_project_reports_router)
api_router.include_router(admin_metrics_router)
api_router.include_router(admin_users_router)
api_router.include_router(admin_project_catalog_router)
api_router.include_router(settings_router)
api_router.include_router(survival_kit_router)
api_router.include_router(admin_insights_router)
api_router.include_router(admin_email_templates_router)
api_router.include_router(admin_job_applicants_router)
api_router.include_router(admin_job_discovery_router)
api_router.include_router(admin_career_roles_router)
api_router.include_router(admin_settings_router)
api_router.include_router(admin_monitoring_router)
api_router.include_router(projects_router)
api_router.include_router(admin_tools_router)
api_router.include_router(admin_router)
api_router.include_router(jobs_router)
api_router.include_router(applications_router)
api_router.include_router(notifications_router)
api_router.include_router(ats_history_router)
api_router.include_router(resumes_router)
api_router.include_router(resume_builder_router)
api_router.include_router(seo_router)
api_router.include_router(skill_intelligence_router)
api_router.include_router(placement_preparation_router)
api_router.include_router(admin_placement_preparation_router)
api_router.include_router(download_router)
api_router.include_router(career_discovery_router)
api_router.include_router(announcements_router)
api_router.include_router(admin_announcements_router)
api_router.include_router(marketplace_router)
api_router.include_router(admin_marketplace_router)
# College requests first: their paths sit under /institutions too.
api_router.include_router(college_requests_router)
api_router.include_router(admin_college_requests_router)
api_router.include_router(institutions_router)
api_router.include_router(admin_institutions_router)
api_router.include_router(placement_profile_router)
api_router.include_router(campus_router)
api_router.include_router(campus_drives_router)
api_router.include_router(mock_tests_router)

__all__ = ["api_router"]


from app.api.routes.preparation_practice import router as preparation_practice_router, admin_router as preparation_bank_router
api_router.include_router(preparation_practice_router)
api_router.include_router(preparation_bank_router)

from app.api.routes.preparation_coding import router as preparation_coding_router
api_router.include_router(preparation_coding_router)
