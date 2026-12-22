"""Records every successful admin write so admins can see who changed what."""
import json
import logging
from typing import Any, Optional

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rate_limiter import client_ip
from app.models.admin_tools import AdminAuditLog
from app.models.user import UserRole

logger = logging.getLogger(__name__)

WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

ACTION_LABELS = {
    "POST /api/admin/placement-preparation/question-bank/{item_id}/restore/{version}": "Restored question version",
    "POST /api/admin/placement-preparation/question-bank/reports/{report_id}/resolve": "Resolved preparation question report",
    "POST /api/admin/placement-preparation/question-bank/import": "Reviewed preparation question import",
    "POST /api/admin/placement-preparation/question-bank/{item_id}/archive": "Archived preparation question",
    "POST /api/admin/placement-preparation/question-bank/companies": "Published company preparation track",
    "PUT /api/admin/placement-preparation/question-bank/companies/{track_id}": "Edited company preparation track",
    "POST /api/admin/institutions/students/recheck-pending": "Re-checked pending student links",
    "POST /api/admin/projects/{identifier}/moderate": "Moderated a project",
    "POST /api/admin/project-reports/{report_id}/resolve": "Closed a project report",
    "PATCH /api/admin/users/{user_id}": "Changed a user account",
    "PATCH /api/admin/project-catalog/{project_id}": "Changed a live project",
    "PUT /api/admin/settings": "Changed platform settings",
    "PUT /api/admin/email-templates": "Changed email templates",
    "POST /api/admin/placement-preparation/roles/reorder": "Reordered placement roles",
    "POST /api/admin/placement-preparation/roles/{role_id}/topics/reorder": "Reordered placement topics",
    "DELETE /api/admin/projects/{identifier}": "Deleted a project",
    "POST /api/admin/projects/clear-all": "Cleared all projects",
    "POST /api/admin/jobs": "Posted a job",
    "PUT /api/admin/jobs/{identifier}": "Edited a job",
    "DELETE /api/admin/jobs/{identifier}": "Deleted a job",
    "PATCH /api/admin/jobs/{identifier}/toggle-status": "Opened or closed a job",
    "PATCH /api/admin/job-applications/{application_id}": "Changed a job application status",
    "POST /api/admin/jobs/{job_id}/announcement": "Told students about a job",
    "POST /api/admin/career-roles": "Added a career role",
    "PUT /api/admin/career-roles/{title}": "Edited a career role",
    "POST /api/admin/career-roles/{title}/visibility": "Showed or hid a career role",
    "POST /api/admin/career-roles/{title}/reset": "Reset a career role to its default",
    "DELETE /api/admin/career-roles/{title}": "Deleted a career role",
    "POST /api/admin/templates": "Added a resume template",
    "PUT /api/admin/templates/{template_id}": "Edited a resume template",
    "DELETE /api/admin/templates/{template_id}": "Deleted a resume template",
    "PATCH /api/admin/templates/{template_id}/toggle-status": "Showed or hid a resume template",
    "POST /api/admin/templates/seed-defaults": "Restored default resume templates",
    "POST /api/admin/templates/clear-all": "Cleared all resume templates",
    "POST /api/admin/templates/upload-file": "Uploaded a resume template file",
    "POST /api/admin/templates/direct-upload": "Uploaded a resume template",
    "POST /api/admin/placement-preparation/roles": "Added a placement role",
    "PUT /api/admin/placement-preparation/roles/{role_id}": "Edited a placement role",
    "DELETE /api/admin/placement-preparation/roles/{role_id}": "Deleted a placement role",
    "POST /api/admin/placement-preparation/roles/{role_id}/topics": "Added a placement topic",
    "PUT /api/admin/placement-preparation/topics/{topic_id}": "Edited a placement topic",
    "DELETE /api/admin/placement-preparation/topics/{topic_id}": "Deleted a placement topic",
    "POST /api/admin/placement-preparation/materials/upload": "Uploaded placement material",
    "PUT /api/admin/placement-preparation/materials/{material_id}": "Edited placement material",
    "DELETE /api/admin/placement-preparation/materials/{material_id}": "Deleted placement material",
    "POST /api/admin/placement-preparation/materials/{material_id}/replace": "Replaced a placement PDF",
    "POST /api/admin/placement-preparation/materials/{material_id}/archive": "Archived placement material",
    "POST /api/admin/placement-preparation/materials/{material_id}/restore": "Restored placement material",
    "POST /api/admin/announcements": "Added an announcement",
    "PUT /api/admin/announcements/{announcement_id}": "Edited an announcement",
    "DELETE /api/admin/announcements/{announcement_id}": "Deleted an announcement",
    "POST /api/admin/emails": "Sent a bulk email",
    "PUT /api/admin/marketplace/settings": "Changed marketplace settings",
    "POST /api/admin/marketplace/{listing_id}/review": "Reviewed a marketplace listing",
    "POST /api/admin/job-discovery/fetch": "Fetched job listings",
    "PATCH /api/admin/job-discovery/{item_id}": "Edited a fetched job listing",
    "POST /api/admin/job-discovery/{item_id}/approve": "Published a fetched job listing",
    "POST /api/admin/job-discovery/{item_id}/reject": "Rejected a fetched job listing",
    "POST /api/admin/job-discovery/{item_id}/archive": "Archived a fetched job listing",
    "POST /api/admin/institutions": "Added a college",
    "PATCH /api/admin/institutions/{institution_id}": "Changed a college",
    "POST /api/admin/institutions/{institution_id}/domains": "Added a college email domain",
    "DELETE /api/admin/institutions/{institution_id}/domains/{domain_id}": "Removed a college email domain",
    "POST /api/admin/institutions/students/{membership_id}/decision": "Decided a student college link",
    "POST /api/admin/institutions/faculty/{membership_id}/decision": "Decided a faculty access request",
    "POST /api/admin/institutions/changes/{request_id}/decision": "Decided a college details change",
    "POST /api/admin/institutions/requests/{request_id}/decision": "Decided a request to add a college",
}

# Writes that change nothing, so they are not logged.
NOT_AUDITED = {"POST /api/admin/emails/preview"}

# Only these request body fields are copied into the log. Never passwords, files or long text.
SAFE_BODY_FIELDS = {
    "action", "status", "is_active", "title", "name", "subject", "company_name", "job_type", "audience",
    "reason", "domain", "kind", "auto_link_enabled",
}
MAX_FIELD_CHARS = 200


def action_label(action: str) -> str:
    return ACTION_LABELS.get(action, action)


def _route_action(request: Request) -> Optional[str]:
    route = request.scope.get("route")
    path = getattr(route, "path", None)
    if not path:
        return None
    # The API router is mounted under /api, so the route path can lack it.
    if not path.startswith("/api/"):
        path = "/api" + path
    return f"{request.method} {path}"


def _short(value: Any) -> Any:
    if isinstance(value, str):
        return value[:MAX_FIELD_CHARS]
    if isinstance(value, (bool, int, float)) or value is None:
        return value
    text = json.dumps(value, default=str)
    return value if len(text) <= MAX_FIELD_CHARS else text[:MAX_FIELD_CHARS]


async def _safe_body(request: Request) -> dict[str, Any]:
    if "application/json" not in request.headers.get("content-type", ""):
        return {}
    try:
        data = json.loads(await request.body() or b"{}")
    except (ValueError, RuntimeError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {k: _short(v) for k, v in data.items() if k in SAFE_BODY_FIELDS}


async def audit_admin_writes(request: Request, db: AsyncSession = Depends(get_db)):
    """Router dependency: after a write succeeds, add one row to the admin log."""
    yield
    if request.method not in WRITE_METHODS:
        return
    action = _route_action(request)
    admin = getattr(request.state, "audit_user", None)
    if not action or action in NOT_AUDITED or admin is None or admin.role != UserRole.ADMIN:
        return
    params = dict(request.path_params)
    target = next(iter(params.values()), None)
    details: dict[str, Any] = {}
    if params:
        details["params"] = params
    if request.query_params:
        details["query"] = {k: _short(v) for k, v in request.query_params.items()}
    body = await _safe_body(request)
    if body:
        details["body"] = body
    try:
        db.add(AdminAuditLog(
            admin_id=admin.id,
            admin_email=admin.email,
            action=action,
            target_id=str(target)[:200] if target is not None else None,
            details=details,
            ip_address=client_ip(request)[:64],
        ))
        await db.commit()
    except Exception:
        await db.rollback()
        logger.exception("Could not write admin audit row for %s", action)
