"""Synthetic end-to-end API checks against a disposable PostgreSQL staging service.

This script deliberately refuses a non-local database or non-local API.
"""
import asyncio
import base64
import io
import json
from pathlib import Path
import os
import uuid
from datetime import datetime, timezone

import httpx
from docx import Document
from openpyxl import Workbook
from sqlalchemy import select, func

from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import get_password_hash
from app.models.institution import Institution, InstitutionDomain, FacultyMembership, StudentMembership, StudentRoster
from app.models.user import User, UserRole
from app.models.platform_settings import PlatformSettings

BASE = "http://127.0.0.1:8091/api"
PASSWORD = "Staging-synthetic-only-2026!"
suffix = uuid.uuid4().hex[:8]


def check(response, expected=200):
    assert response.status_code == expected, f"{response.request.method} {response.request.url.path}: {response.status_code} {response.text[:500]}"
    return response.json()


def workbook(rows):
    book = Workbook()
    for row in rows:
        book.active.append(row)
    stream = io.BytesIO()
    book.save(stream)
    return base64.b64encode(stream.getvalue()).decode()


async def prepare():
    if engine.dialect.name != "postgresql" or engine.url.host not in ("127.0.0.1", "localhost") or engine.url.database != "aspirepath_staging":
        raise RuntimeError("Use a disposable local PostgreSQL database named aspirepath_staging.")
    email = {name: f"{name}-{suffix}@example.com" for name in ("admin", "faculty", "outsider", "student", "manual")}
    email["institutional"] = f"student-{suffix}@verified-{suffix}.example.com"
    async with AsyncSessionLocal() as db:
        college = Institution(name="Synthetic staging college", slug=f"stage-{suffix}", status="approved",
            roster_enabled=True, manual_enabled=True, institutional_otp_enabled=True, auto_link_enabled=False)
        other = Institution(name="Separate synthetic college", slug=f"other-{suffix}", status="approved", roster_enabled=True)
        db.add_all([college, other])
        await db.flush()
        db.add(InstitutionDomain(institution_id=college.id, domain=f"verified-{suffix}.example.com", kind="student"))
        users = {}
        for name, address in email.items():
            user = User(email=address, full_name=f"Staging {name}", hashed_password=get_password_hash(PASSWORD),
                role=UserRole.ADMIN if name == "admin" else UserRole.STUDENT, is_active=True, is_verified=True)
            db.add(user)
            users[name] = user
        await db.flush()
        db.add(FacultyMembership(user_id=users["faculty"].id, institution_id=college.id,
            institutional_email=email["faculty"], designation="Teaching staff", status="approved",
            email_verified_at=datetime.now(timezone.utc)))
        existing = (await db.execute(select(PlatformSettings).where(PlatformSettings.key == "general"))).scalar_one_or_none()
        value = {"adaptive_career_discovery": True, "interactive_preparation": True, "isolated_coding_practice": True,
            "voice_interviews": True, "ai_interview_feedback": True}
        if existing:
            existing.value = value
        else:
            db.add(PlatformSettings(key="general", value=value))
        await db.commit()
        return email, str(college.id), str(other.id)


async def main():
    email, college, other = await prepare()
    clients = {}
    user_ids = {}
    try:
        for name, address in email.items():
            client = httpx.AsyncClient(base_url=BASE, timeout=70)
            response = check(await client.post("/auth/login", json={"email": address, "password": PASSWORD}))
            client.headers["Authorization"] = f"Bearer {response['access_token']}"
            clients[name] = client
            user_ids[name] = response["user"]["id"]
        admin, faculty, outsider, student, manual, institutional = [clients[name] for name in
            ("admin", "faculty", "outsider", "student", "manual", "institutional")]
        path = f"/institutions/{college}/roster"
        assert (await outsider.get(path)).status_code == 403
        assert (await faculty.get(f"/institutions/{other}/roster")).status_code == 403

        rows = [["full_name", "roll_number", "email", "degree", "branch", "section", "graduation_year"],
                ["Synthetic student", f"ROLL-{suffix}", email["student"], "B.Tech", "CSE", "A", 2028]]
        body = {"xlsx_base64": workbook(rows)}
        preview = check(await faculty.post(path + "/import", json=body))
        assert not preview["errors"] and preview["changes"][0]["kind"] == "new"
        committed = check(await faculty.post(path + "/import", json={**body, "preview_token": preview["preview_token"]}))
        assert committed["counts"]["new"] == 1
        # Concurrent requests must claim once and return a controlled conflict on the second.
        payload = {"institution_id": college, "roll_number": f"ROLL-{suffix}", "verification_route": "roster", "consent": True}
        responses = await asyncio.gather(*(student.post("/institutions/me/student", json=payload) for _ in range(2)))
        assert sorted(r.status_code for r in responses) == [202, 409], [r.text[:300] for r in responses]
        assert (await outsider.post("/institutions/me/student", json=payload)).status_code == 409
        assert check(await manual.post("/institutions/me/student", json={**payload, "roll_number": f"MAN-{suffix}", "verification_route": "manual"}), 202)["status"] == "pending_approval"
        approved = check(await institutional.post("/institutions/me/student", json={
            "institution_id": college, "roll_number": f"INST-{suffix}", "verification_route": "institutional",
            "college_email": email["institutional"], "consent": True}), 202)
        assert approved["status"] == "approved"
        async with AsyncSessionLocal() as db:
            count = (await db.execute(select(func.count()).select_from(StudentRoster).where(StudentRoster.roll_number == f"ROLL-{suffix}".upper(),
                StudentRoster.claimed_user_id.is_not(None)))).scalar_one()
            assert count == 1

        # Verify the existing placement workflow and campus scope on PostgreSQL.
        check(await student.put("/placement-profile/me/steps/3", json={"values": {"cgpa": 8.4, "cgpa_scale": "10",
            "tenth_score": 92, "tenth_scale": "percent", "twelfth_route": "not_applicable"}}))
        check(await student.put("/placement-profile/me/steps/4", json={"values": {"active_backlogs": 0,
            "historical_backlogs": 0, "education_gap_months": 0}}))
        check(await faculty.post(f"/campus/students/{user_ids['student']}/verify", json={
            "fields": ["graduation_year", "branch", "cgpa", "cgpa_scale", "active_backlogs"]}))
        drive = check(await faculty.post("/campus/drives", json={"title": "Synthetic graduate internship",
            "company_name": "Synthetic Company", "criteria": {"batches": [2028], "branches": ["CSE"],
            "min_cgpa": 7.0, "cgpa_scale": "10", "max_active_backlogs": 0}}), 201)
        check(await faculty.post(f"/campus/drives/{drive['id']}/publish"))
        check(await faculty.put(f"/placement-preparation/practice/faculty/drives/{drive['id']}",
            json={"checklist": ["Review Python fundamentals", "Complete one timed practice"]}))
        before = check(await student.get("/campus/my/drives"))
        assert any(row["id"] == drive["id"] and not row["can_apply"] for row in before["drives"])
        assert (await student.post(f"/campus/my/drives/{drive['id']}/interest")).status_code == 409
        check(await student.put("/placement-profile/me/steps/8", json={"values": {
            "placement_status": "looking", "preferences": {"roles": ["Software engineer"]}}}))
        mine = check(await student.get("/campus/my/drives"))
        assert any(row["id"] == drive["id"] and row["can_apply"] for row in mine["drives"])
        assert (await outsider.post(f"/campus/my/drives/{drive['id']}/interest")).status_code == 404
        check(await student.post(f"/campus/my/drives/{drive['id']}/interest"))
        dashboard = check(await student.get("/campus/my/drives?dashboard=true"))
        assert dashboard["linked"] and dashboard["announcements"]
        assert any(row["id"] == drive["id"] and row["application"] == "interested" for row in dashboard["drives"])
        document = Document()
        for line in ("Location: Hyderabad", "Education", "B.Tech in Computer Science", "CGPA: 6.0/10",
                     "Projects", "Synthetic staging project"):
            document.add_paragraph(line)
        buffer = io.BytesIO()
        document.save(buffer)
        preview = check(await student.post("/placement-profile/me/resume-preview/upload", files={
            "file": ("synthetic.docx", buffer.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}))
        assert "cgpa" not in preview["values"] and preview["values"]["resume_details"]["projects"] == ["Synthetic staging project"]
        imported = check(await student.post("/placement-profile/me/resume-import", json={
            "values": preview["values"], "preview_token": preview["preview_token"]}))
        assert imported["values"]["cgpa"] == 8.4 and imported["verification"]["cgpa"] == "verified"
        assert imported["resume_imported_at"] and imported["values"]["current_city"] == "Hyderabad"
        saved_resume = check(await student.post("/resume-builder/resumes", json={"title": "Synthetic staging resume",
            "projects": [{"name": "Saved resume browser project"}], "skills": ["Kotlin"]}), 201)
        prepared = check(await student.get("/placement-preparation/practice/drives"))
        assert any(row["id"] == drive["id"] and row["checklist"] for row in prepared)
        # Resume/ATS continues to work when Gemini is unavailable.
        analysis = check(await student.post("/resumes/analyze-ats", json={"analysis_mode": "health_check",
            "resume_title": "Synthetic staging CV", "resume_text": "Synthetic Learner; Python developer; Education: B.Tech Computer Science; Project: Built and tested a small Python REST API; Skills: Python, SQL, Git."}))
        assert analysis is not None
        print("Verified scoped campus drive, faculty approval, and resume/ATS fallback.")
        check(await student.post("/career-discovery/save-progress", json={"technical_interests": ["Python Development"],
            "skill_level": "beginner", "career_goals": {"preferred_activity": "Backend Development"}}))
        session = check(await student.post("/career-discovery/generate-assessment"))
        questions = session["questions"]
        assert len(questions) >= 15 and "correct_option" not in questions[0]
        answers = {item["id"]: "U" for item in questions}
        result = check(await student.post("/career-discovery/submit-assessment", json={"session_id": session["session_id"], "answers": answers}))
        assert result["status"] == "completed"
        check(await student.post("/career-discovery/select-role", json={"role_name": "Data Analyst"}))
        check(await student.post("/career-discovery/select-role", json={"role_name": "Python Developer"}))
        check(await student.post("/career-discovery/reset"))
        retake = check(await student.post("/career-discovery/generate-assessment"))
        assert retake["session_id"] != session["session_id"]
        check(await student.post("/career-discovery/submit-assessment", json={"session_id": retake["session_id"],
            "answers": {item["id"]: "U" for item in retake["questions"]}}))
        check(await student.post("/career-discovery/select-role", json={"role_name": "Python Developer"}))
        plan = check(await student.get("/placement-preparation/practice/plan"))
        assert plan["role"] == "Python Developer"
        practice = "/placement-preparation/practice"
        attempt = check(await student.post(practice + "/attempts", json={"mode": "mock", "minutes": 5}))
        assert all("correct_option" not in q for q in attempt["questions"])
        assert (await outsider.get(f"{practice}/attempts/{attempt['id']}")).status_code == 404
        finished = check(await student.post(f"{practice}/attempts/{attempt['id']}/submit"))
        assert finished["finished_at"]
        assert check(await student.post(f"{practice}/attempts/{attempt['id']}/submit"))["result"] == finished["result"]
        interview = check(await student.post(practice + "/interviews", json={"interview_type": "hr"}))
        assert (await student.post(f"{practice}/interviews/{interview['id']}/transcribe",
            data={"consent": "false"}, files={"audio": ("test.wav", b"synthetic", "audio/wav")})).status_code == 403
        check(await student.post(f"{practice}/interviews/{interview['id']}/response", json={"index": 0, "response": "Synthetic interview answer."}))
        review = check(await student.post(f"{practice}/interviews/{interview['id']}/finish", json={"ai_consent": False}))
        assert review["feedback"]["status"] == "self_review"
        assert (await outsider.get(f"{practice}/faculty/{college}/topics")).status_code == 403
        assert check(await faculty.get(f"{practice}/faculty/{college}/topics"))["topics"] == []
        assert (await outsider.get("/admin/placement-preparation/question-bank")).status_code == 403
        coding = "/placement-preparation/coding"
        catalog = check(await student.get(coding))
        assert catalog["enabled"] and all("hidden" not in exercise for exercise in catalog["exercises"])
        graded = check(await student.post(coding + "/sum-integers/submit",
            json={"language": "python", "code": "print(sum(map(int,input().split())))"}))
        assert graded["passed"] == graded["total"] == 4
        fixture = os.environ.get("ASPIRE_STAGING_FIXTURE")
        if fixture:
            Path(fixture).write_text(json.dumps({"emails": email, "college_id": college, "resume_id": saved_resume["id"]}), encoding="utf-8")
        print("PostgreSQL staging verified: authenticated roles, college isolation, native Excel, concurrent claim, career attempt, immutable mock, interview consent, scoped analytics and actual coding runner.")
    finally:
        await asyncio.gather(*(client.aclose() for client in clients.values()))
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
