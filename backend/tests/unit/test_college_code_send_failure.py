"""Sending a college code must fail with a clear message, never a bare 500."""
import pytest
from sqlalchemy import select

from app.models.institution import StudentMembership
from app.services.email_service import EmailService
from tests.unit.test_institutions import act_as, client, db_session, link_body, make_college, make_user  # noqa: F401


@pytest.mark.asyncio
async def test_student_link_reports_email_failure(client, db_session, monkeypatch):
    async def fail(cls, **kwargs):
        return False

    monkeypatch.setattr(EmailService, "_dispatch_email", classmethod(fail))
    monkeypatch.setattr(EmailService, "_development_dispatch", staticmethod(lambda: False))
    college = await make_college(db_session)
    student = await make_user(db_session, "ravi@example.com")
    act_as(student)
    res = await client.post("/api/institutions/me/student", json=link_body(college))
    print(res.status_code, res.text[:300])
    assert res.status_code == 503
    assert res.json()["detail"]


@pytest.mark.asyncio
async def test_faculty_request_reports_email_failure(client, db_session, monkeypatch):
    async def fail(cls, **kwargs):
        return False

    monkeypatch.setattr(EmailService, "_dispatch_email", classmethod(fail))
    monkeypatch.setattr(EmailService, "_development_dispatch", staticmethod(lambda: False))
    college = await make_college(db_session, domains=(("aurora.edu.in", "faculty"),))
    staff = await make_user(db_session, "staff@example.com")
    act_as(staff)
    body = {"institution_id": str(college.id), "college_email": "officer@aurora.edu.in",
            "designation": "Placement officer", "proof_note": ""}
    res = await client.post("/api/institutions/me/faculty", json=body)
    print(res.status_code, res.text[:300])
    assert res.status_code == 503
    assert res.json()["detail"]
