import io

import pytest
from docx import Document
from reportlab.pdfgen import canvas

from app.models.placement_profile import PlacementProfile
from app.models.resume import Resume
from app.services.placement_resume import extract_text_suggestions
from tests.unit.test_institutions import act_as, client, db_session, make_college, make_user  # noqa: F401
from tests.unit.test_placement_profile import link_student, make_faculty


URL = "/api/placement-profile/me"
LINES = ["Name: Asha Kumar", "Phone: +91 98765 43210", "Location: Hyderabad", "github.com/asha-test",
         "Education", "B.Tech in Computer Science", "Graduation year: 2027", "CGPA: 8.4/10",
         "Technical Skills", "Python, SQL", "Projects", "Weather Dashboard", "Internships", "Software intern at Example Co",
         "Certifications", "Cloud Fundamentals"]


def resume_bytes(fmt):
    buffer = io.BytesIO()
    if fmt == "docx":
        doc = Document()
        for line in LINES:
            doc.add_paragraph(line)
        doc.save(buffer)
    else:
        pdf = canvas.Canvas(buffer)
        for i, line in enumerate(LINES):
            pdf.drawString(40, 800 - i * 20, line)
        pdf.save()
    return buffer.getvalue()


@pytest.mark.parametrize("fmt", ["pdf", "docx"])
async def test_upload_preview_confirm_preserves_verified_and_reports_gaps(client, db_session, fmt):
    college = await make_college(db_session)
    student = await make_user(db_session, "resume@example.com")
    teacher = await make_faculty(db_session, college)
    await link_student(db_session, student, college)
    db_session.add(PlacementProfile(user_id=student.id, institution_id=college.id, cgpa=9.1, cgpa_scale="10",
                                    verification={"cgpa": "verified", "cgpa_scale": "verified"}, preferences={}))
    await db_session.commit()
    act_as(student)
    preview = await client.post(f"{URL}/resume-preview/upload", files={"file": (f"resume.{fmt}", resume_bytes(fmt))})
    assert preview.status_code == 200, preview.text
    values = preview.json()["values"]
    assert values["degree"] == "B.Tech" and values["branch"] == "CSE"
    assert values["graduation_year"] == 2027 and values["phone"] == "+91 98765 43210"
    assert values["skills"] == ["Python", "SQL"] and values["has_experience"] is True
    assert values["resume_details"]["projects"] == ["Weather Dashboard"]
    assert values["resume_details"]["certifications"] == ["Cloud Fundamentals"]
    assert "cgpa" not in values and "full_name" not in values
    before = (await client.get(URL)).json()
    assert before["values"]["degree"] is None
    values["current_city"] = "Secunderabad"
    values.update(cgpa=3.0, cgpa_scale="4")  # Tampered/stale confirmation cannot alter verified values.
    saved = await client.post(f"{URL}/resume-import", json={"values": values, "preview_token": preview.json()["preview_token"]})
    assert saved.status_code == 200, saved.text
    profile = saved.json()
    assert profile["values"]["current_city"] == "Secunderabad"
    assert profile["values"]["cgpa"] == 9.1 and profile["verification"]["cgpa"] == "verified"
    assert profile["verification"]["degree"] == "self_reported"
    assert profile["values"]["full_name"] == student.full_name and profile["college"]["id"] == str(college.id)
    assert profile["values"]["active_backlogs"] is None
    assert profile["resume_imported_at"] is not None and all(item["field"] != "resume" for item in profile["progress"]["missing"])
    assert any(field["field"] == "active_backlogs" for field in profile["essential"]["missing"])
    repeated = await client.post(f"{URL}/resume-import", json={"values": values, "preview_token": preview.json()["preview_token"]})
    assert repeated.status_code == 200 and repeated.json()["imported_fields"] == []
    act_as(teacher)
    read = await client.get(f"/api/campus/students/{student.id}/placement-profile")
    assert read.status_code == 200 and read.json()["values"]["resume_details"]["projects"] == ["Weather Dashboard"]


async def test_saved_resume_ownership_and_validation(client, db_session):
    owner = await make_user(db_session, "owner@example.com")
    other = await make_user(db_session, "other@example.com")
    resume = Resume(user_id=owner.id, title="Resume", personal_info={"phone": "9876543210", "portfolio": "https://example.com"},
                    education=[{"degree": "B.Tech in Information Technology", "gpa": "8.6/10", "end_date": "2027"}],
                    projects=[{"name": "Portfolio"}], certifications=[{"name": "Python", "issuer": "Example"}])
    db_session.add(resume)
    await db_session.commit()
    act_as(other)
    assert (await client.post(f"{URL}/resume-preview/saved/{resume.id}")).status_code == 404
    act_as(owner)
    response = await client.post(f"{URL}/resume-preview/saved/{resume.id}")
    assert response.status_code == 200, response.text
    values = response.json()["values"]
    assert values["cgpa"] == 8.6 and values["cgpa_scale"] == "10" and values["branch"] == "IT"
    assert values["portfolio_url"] == "https://example.com"
    assert "has_experience" not in values
    assert values["resume_details"]["certifications"] == ["Python · Example"]
    token = response.json()["preview_token"]
    assert (await client.post(f"{URL}/resume-import", json={"values": {"institution_id": str(other.id)}, "preview_token": token})).status_code == 422
    act_as(other)
    assert (await client.post(f"{URL}/resume-import", json={"values": {}, "preview_token": token})).status_code == 422
    act_as(owner)
    assert (await client.post(f"{URL}/resume-preview/upload", files={"file": ("resume.txt", b"Not a resume")})).status_code == 400


def test_unstated_academic_information_never_invented():
    values = extract_text_suggestions("Education\nB.Tech in Computer Science\nCGPA 8.1\nProjects\nWeb app")
    assert values["cgpa"] == 8.1 and "cgpa_scale" not in values
    assert "graduation_year" not in values and "has_experience" not in values
    assert "active_backlogs" not in values
    ambiguous = extract_text_suggestions("Education\nB.Tech in Computer Science\nM.Tech in Computer Science\nCGPA 8.1/10")
    assert "degree" not in ambiguous and "cgpa" not in ambiguous
