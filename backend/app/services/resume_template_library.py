"""Six original resume templates built in code: an A4 PDF, an editable Word file and a PNG preview each.

All are single column with real text (no images of text), so ATS parsers can read them.
`seed_library` stores the files like an admin upload and adds catalog entries that are not there yet,
so admin edits to existing entries are kept.
"""
import io
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, RGBColor, Cm
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

PAGE_W, PAGE_H = A4


@dataclass
class Entry:
    title: str
    meta: str = ""
    bullets: List[str] = field(default_factory=list)


@dataclass
class Section:
    heading: str
    entries: List[Entry] = field(default_factory=list)
    lines: List[str] = field(default_factory=list)


@dataclass
class LibraryTemplate:
    id: str
    name: str
    badge: str
    category: str
    description: str
    best_for: str
    accent: str
    font: str = "Helvetica"
    bold_font: str = "Helvetica-Bold"
    rule: bool = True
    header_band: bool = False
    centered_header: bool = False
    one_page: bool = True
    sections: List[Section] = field(default_factory=list)


HEADER = {
    "name": "Your Name",
    "headline": "Role you are applying for",
    "contact": "you@example.com  |  +91 90000 00000  |  City, State  |  linkedin.com/in/yourname  |  github.com/yourname",
}

STUDENT_SECTIONS = [
    Section("Summary", lines=[
        "Final year computer science student who builds web apps end to end. Looking for a software engineering role.",
    ]),
    Section("Education", entries=[
        Entry("B.Tech, Computer Science and Engineering", "Your College, City  |  2022 to 2026  |  CGPA 8.4 / 10"),
        Entry("Class XII, State Board", "Your School, City  |  2022  |  91%"),
    ]),
    Section("Projects", entries=[
        Entry("Campus Placement Tracker", "React, FastAPI, PostgreSQL  |  github.com/yourname/placement-tracker", [
            "Built a portal where 300 students track applications and interview rounds.",
            "Added role based access for students and coordinators with JWT sessions.",
        ]),
        Entry("Expense Splitter App", "Flutter, Firebase", [
            "Shared bills between friends with live sync; used by 40 people in hostel.",
        ]),
    ]),
    Section("Skills", lines=[
        "Languages: Python, JavaScript, Java, SQL",
        "Tools: React, FastAPI, Git, Docker, PostgreSQL, Linux",
    ]),
    Section("Achievements", lines=[
        "Top 10 in college hackathon 2025 out of 120 teams.",
        "Volunteer lead, coding club workshops for first year students.",
    ]),
]

EXPERIENCED_SECTIONS = [
    Section("Summary", lines=[
        "Software engineer with 4 years of experience building payment and reporting systems. "
        "Led a team of 3 and cut report run time by 60%.",
    ]),
    Section("Experience", entries=[
        Entry("Senior Software Engineer, Company Name", "Bengaluru  |  2023 to present", [
            "Led the rebuild of the billing service in Python; error rate dropped from 2% to 0.3%.",
            "Mentored 3 engineers and ran weekly design reviews.",
        ]),
        Entry("Software Engineer, Company Name", "Hyderabad  |  2021 to 2023", [
            "Built reporting APIs used by 50 client teams; moved heavy jobs to a queue.",
            "Added tests that took coverage from 40% to 85%.",
        ]),
    ]),
    Section("Skills", lines=[
        "Backend: Python, Go, PostgreSQL, Redis, Kafka",
        "Cloud: AWS, Docker, Terraform, GitHub Actions",
    ]),
    Section("Education", entries=[
        Entry("B.E., Information Technology", "Your College, City  |  2017 to 2021"),
    ]),
    Section("Certifications", lines=["AWS Certified Developer, Associate (2024)"]),
]

TECHNICAL_SECTIONS = [
    Section("Summary", lines=[
        "Backend focused engineer. Enjoys APIs, databases and clean deploys. Ships tested code with clear docs.",
    ]),
    Section("Technical Skills", lines=[
        "Languages: Python, C++, Java, TypeScript, SQL",
        "Backend: FastAPI, Django, Node.js, REST, GraphQL",
        "Data and DevOps: PostgreSQL, MongoDB, Redis, Docker, Kubernetes, AWS",
        "Practices: unit and integration tests, CI/CD, code review",
    ]),
    Section("Projects", entries=[
        Entry("Rate Limited URL Shortener", "Go, Redis, Docker  |  github.com/yourname/short", [
            "Handles 2,000 requests per second on one small server in load tests.",
            "Token bucket limiter with Redis; 95% test coverage.",
        ]),
        Entry("Log Search Service", "Python, Elasticsearch", [
            "Indexes 5 GB of logs a day and returns searches in under 200 ms.",
        ]),
    ]),
    Section("Experience", entries=[
        Entry("Backend Intern, Company Name", "Remote  |  May 2025 to July 2025", [
            "Wrote an export API that replaced a manual weekly task for the ops team.",
        ]),
    ]),
    Section("Education", entries=[
        Entry("B.Tech, Computer Science", "Your College, City  |  2022 to 2026  |  CGPA 8.1 / 10"),
    ]),
]

TEMPLATES: List[LibraryTemplate] = [
    LibraryTemplate(
        "classic-professional", "Classic Professional", "ATS-Friendly", "Professional",
        "Timeless layout with clear section rules. Works for any role and any reader.",
        "Freshers, Students, All Roles", "#1F2937", font="Times-Roman", bold_font="Times-Bold",
        centered_header=True, sections=STUDENT_SECTIONS,
    ),
    LibraryTemplate(
        "modern-accent", "Modern Accent", "Modern", "Modern",
        "Clean sans serif type with one blue accent for headings. Easy to scan.",
        "Students, Developers, Designers", "#1D4ED8", sections=STUDENT_SECTIONS,
    ),
    LibraryTemplate(
        "minimal-clean", "Minimal Clean", "Minimal", "Minimal",
        "Lots of white space and no lines. Lets your content speak.",
        "Students, Analysts, Product Roles", "#111827", rule=False, sections=STUDENT_SECTIONS,
    ),
    LibraryTemplate(
        "technical-engineer", "Technical Engineer", "Technical", "Technical",
        "Skills first, then projects with numbers. Built for engineering roles.",
        "Software, Data and DevOps Engineers", "#0F766E", sections=TECHNICAL_SECTIONS,
    ),
    LibraryTemplate(
        "fresher-one-page", "Fresher One Page", "Single Page", "Single Page",
        "Fits education, projects, skills and achievements on one page.",
        "Freshers, Interns, Final Year Students", "#B45309", header_band=True, sections=STUDENT_SECTIONS,
    ),
    LibraryTemplate(
        "experienced-professional", "Experienced Professional", "Experienced", "Experienced",
        "Experience first with results in each line. For 2 or more years of work.",
        "Experienced Candidates, Team Leads", "#374151", one_page=False, sections=EXPERIENCED_SECTIONS,
    ),
]


# ---------------------------------------------------------------- PDF

def _wrap(c: canvas.Canvas, text: str, font: str, size: float, width: float) -> List[str]:
    words, lines, current = text.split(), [], ""
    for word in words:
        trial = f"{current} {word}".strip()
        if c.stringWidth(trial, font, size) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def build_pdf(t: LibraryTemplate) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"{t.name} resume template")
    c.setAuthor("AspirePath")
    margin = 18 * 2.835  # 18 mm
    width = PAGE_W - 2 * margin
    accent = HexColor(t.accent)
    ink = HexColor("#111827")
    muted = HexColor("#4B5563")
    y = PAGE_H - margin

    def new_page_if_needed(needed: float):
        nonlocal y
        if y - needed < margin:
            c.showPage()
            y = PAGE_H - margin

    # Header
    if t.header_band:
        c.setFillColor(accent)
        c.rect(0, PAGE_H - 30 * 2.835, PAGE_W, 30 * 2.835, stroke=0, fill=1)
        c.setFillColor(HexColor("#FFFFFF"))
        c.setFont(t.bold_font, 22)
        c.drawString(margin, PAGE_H - 15 * 2.835, HEADER["name"])
        c.setFont(t.font, 10.5)
        c.drawString(margin, PAGE_H - 22 * 2.835, HEADER["headline"])
        y = PAGE_H - 30 * 2.835 - 16
        c.setFillColor(muted)
        c.setFont(t.font, 8.5)
        c.drawString(margin, y, HEADER["contact"])
        y -= 18
    else:
        draw = (lambda yy, s: c.drawCentredString(PAGE_W / 2, yy, s)) if t.centered_header else (lambda yy, s: c.drawString(margin, yy, s))
        c.setFillColor(ink)
        c.setFont(t.bold_font, 22)
        draw(y - 8, HEADER["name"])
        y -= 26
        c.setFillColor(accent if not t.centered_header else muted)
        c.setFont(t.font, 11)
        draw(y, HEADER["headline"])
        y -= 15
        c.setFillColor(muted)
        c.setFont(t.font, 8.5)
        draw(y, HEADER["contact"])
        y -= 18 if t.rule else 24

    for section in t.sections:
        new_page_if_needed(40)
        c.setFillColor(accent)
        c.setFont(t.bold_font, 11)
        c.drawString(margin, y, section.heading.upper() if t.rule else section.heading)
        y -= 4
        if t.rule:
            c.setStrokeColor(accent)
            c.setLineWidth(0.8)
            c.line(margin, y, PAGE_W - margin, y)
        y -= 13
        for line in section.lines:
            for part in _wrap(c, line, t.font, 9.8, width):
                new_page_if_needed(14)
                c.setFillColor(ink)
                c.setFont(t.font, 9.8)
                c.drawString(margin, y, part)
                y -= 13
        for entry in section.entries:
            new_page_if_needed(30)
            c.setFillColor(ink)
            c.setFont(t.bold_font, 10.2)
            c.drawString(margin, y, entry.title)
            y -= 12.5
            if entry.meta:
                c.setFillColor(muted)
                c.setFont(t.font, 9)
                c.drawString(margin, y, entry.meta)
                y -= 12.5
            for bullet in entry.bullets:
                parts = _wrap(c, bullet, t.font, 9.6, width - 12)
                for i, part in enumerate(parts):
                    new_page_if_needed(13)
                    c.setFillColor(ink)
                    c.setFont(t.font, 9.6)
                    if i == 0:
                        c.drawString(margin + 2, y, "•")
                    c.drawString(margin + 12, y, part)
                    y -= 12.5
            y -= 4
        y -= 8

    c.save()
    return buf.getvalue()


# ---------------------------------------------------------------- Word

def _hex_rgb(value: str) -> RGBColor:
    value = value.lstrip("#")
    return RGBColor(int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16))


def build_docx(t: LibraryTemplate) -> bytes:
    doc = Document()
    font_name = "Times New Roman" if t.font.startswith("Times") else "Calibri"
    style = doc.styles["Normal"]
    style.font.name = font_name
    style.font.size = Pt(10.5)
    for s in doc.sections:
        s.page_width, s.page_height = Cm(21.0), Cm(29.7)
        s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(1.8)
    accent = _hex_rgb(t.accent)

    def para(text="", size=10.5, bold=False, color=None, align=None, space_after=2):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(space_after)
        p.paragraph_format.space_before = Pt(0)
        if align:
            p.alignment = align
        run = p.add_run(text)
        run.font.size = Pt(size)
        run.bold = bold
        if color is not None:
            run.font.color.rgb = color
        return p

    align = WD_ALIGN_PARAGRAPH.CENTER if t.centered_header else None
    para(HEADER["name"], 22, True, align=align)
    para(HEADER["headline"], 11, color=accent, align=align)
    para(HEADER["contact"], 9, color=_hex_rgb("#4B5563"), align=align, space_after=10)
    for section in t.sections:
        para(section.heading.upper() if t.rule else section.heading, 11.5, True, accent, space_after=4)
        for line in section.lines:
            para(line)
        for entry in section.entries:
            para(entry.title, 10.5, True, space_after=0)
            if entry.meta:
                para(entry.meta, 9.5, color=_hex_rgb("#4B5563"))
            for bullet in entry.bullets:
                p = doc.add_paragraph(bullet, style="List Bullet")
                p.paragraph_format.space_after = Pt(1)
        para("", space_after=4)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------- preview

def build_preview_png(pdf_bytes: bytes, width_px: int = 640) -> bytes:
    import pymupdf

    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as pdf:
        page = pdf[0]
        zoom = width_px / page.rect.width
        return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("png")


def build_files(t: LibraryTemplate) -> Dict[str, bytes]:
    pdf = build_pdf(t)
    return {"pdf": pdf, "docx": build_docx(t), "png": build_preview_png(pdf)}


# ---------------------------------------------------------------- catalog

def storage_key(template_id: str, ext: str) -> str:
    # The part after the first "_" becomes the download file name.
    return f"templates/library_{template_id}.{ext}"


def catalog_entry(t: LibraryTemplate) -> Dict:
    url = lambda ext: f"/api/resumes/templates/file/{storage_key(t.id, ext)}"  # noqa: E731
    return {
        "id": t.id,
        "name": t.name,
        "badge": t.badge,
        "category": t.category,
        "description": t.description,
        "tagline": t.description,
        "ats_score": "ATS safe",
        "best_for": t.best_for,
        "preview_accent": t.accent,
        "preview_image_url": url("png"),
        "download_url": url("pdf"),
        "docx_download_url": url("docx"),
        "uploaded_file_name": f"{t.id}.pdf",
        "file_type": ".pdf",
        "one_page": t.one_page,
        "is_active": True,
        "is_custom": False,
        "is_library": True,
    }


async def seed_library(db, owner_id, catalog: List[Dict]) -> Tuple[int, List[str]]:
    """Store files and add missing templates to `catalog` (in place). Returns (added, ids)."""
    from sqlalchemy import select

    from app.models.stored_archive import StoredArchive

    existing = {str(item.get("id", "")).lower() for item in catalog}
    added: List[str] = []
    for t in TEMPLATES:
        if t.id in existing:
            continue
        for ext, content in build_files(t).items():
            key = storage_key(t.id, ext)
            row = (await db.execute(select(StoredArchive).where(StoredArchive.storage_key == key))).scalar_one_or_none()
            if row is None:
                db.add(StoredArchive(storage_key=key, owner_id=owner_id, content=content))
            else:
                row.content = content
        catalog.append(catalog_entry(t))
        added.append(t.id)
    if added:
        await db.flush()
    return len(added), added


def get_template(template_id: str) -> Optional[LibraryTemplate]:
    return next((t for t in TEMPLATES if t.id == template_id), None)
