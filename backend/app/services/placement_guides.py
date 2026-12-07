"""Developer-written placement guides.

Markdown sources live in ``backend/content/placement-guides``. This module
parses them, renders branded per-topic PDFs and seeds them as preparation
materials. Seeding is idempotent: existing roles, topics and materials are
matched by slug or file name and left as they are.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path
from typing import Dict, List, Optional
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

logger = logging.getLogger(__name__)

GUIDES_DIR = Path(__file__).resolve().parents[2] / "content" / "placement-guides"
SECTION_NAMES = (
    "Learning objectives",
    "Key concepts",
    "Interview questions",
    "Common mistakes",
    "Revision summary",
)
DIFFICULTIES = ("Beginner", "Intermediate", "Advanced")
GUIDE_FILE_PREFIX = "aspirepath-guide"

INK = colors.HexColor("#0F172A")
BODY = colors.HexColor("#334155")
MUTED = colors.HexColor("#64748B")
ACCENT = colors.HexColor("#0F766E")
RULE = colors.HexColor("#CBD5E1")
CODE_BG = colors.HexColor("#F1F5F9")


@dataclass
class GuideTopic:
    name: str
    slug: str
    difficulty: str
    summary: str
    sections: Dict[str, str] = field(default_factory=dict)
    matches: List[str] = field(default_factory=list)


@dataclass
class Guide:
    role: str
    slug: str
    icon: str
    version: str
    reviewed: str
    description: str
    title: str
    topics: List[GuideTopic] = field(default_factory=list)


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def parse_guide(text: str) -> Guide:
    """Parse one guide markdown document. Raises ValueError when malformed."""
    text = text.replace("\r\n", "\n")
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    if not match:
        raise ValueError("Guide is missing its front matter block.")
    meta: Dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.strip()] = value.strip()
    for key in ("role", "slug", "icon", "version", "reviewed", "description"):
        if not meta.get(key):
            raise ValueError(f"Guide front matter needs '{key}'.")

    body = match.group(2)
    title_match = re.search(r"^# (.+)$", body, re.M)
    if not title_match:
        raise ValueError("Guide needs a '# Title' line.")

    guide = Guide(
        role=meta["role"],
        slug=meta["slug"],
        icon=meta["icon"],
        version=meta["version"],
        reviewed=meta["reviewed"],
        description=meta["description"],
        title=title_match.group(1).strip(),
    )

    chunks = re.split(r"^## (.+)$", body, flags=re.M)
    for i in range(1, len(chunks), 2):
        name = chunks[i].strip()
        lines = chunks[i + 1].strip("\n").split("\n")
        if not lines or not lines[0].startswith("difficulty:"):
            raise ValueError(f"Topic '{name}' needs a difficulty line.")
        difficulty = lines[0].split(":", 1)[1].strip()
        if difficulty not in DIFFICULTIES:
            raise ValueError(f"Topic '{name}' has unknown difficulty '{difficulty}'.")
        matches: List[str] = []
        if len(lines) > 1 and lines[1].startswith("matches:"):
            matches = [m.strip() for m in lines.pop(1).split(":", 1)[1].split(",") if m.strip()]
        summary = lines[1].strip() if len(lines) > 1 else ""
        rest = "\n".join(lines[2:])
        sections: Dict[str, str] = {}
        parts = re.split(r"^### (.+)$", rest, flags=re.M)
        for j in range(1, len(parts), 2):
            sections[parts[j].strip()] = parts[j + 1].strip()
        missing = [s for s in SECTION_NAMES if not sections.get(s)]
        if missing:
            raise ValueError(f"Topic '{name}' is missing: {', '.join(missing)}.")
        guide.topics.append(
            GuideTopic(name=name, slug=slugify(name), difficulty=difficulty, summary=summary,
                       sections=sections, matches=matches)
        )
    if not guide.topics:
        raise ValueError("Guide has no topics.")
    return guide


def load_guides(directory: Path = GUIDES_DIR) -> List[Guide]:
    return [parse_guide(p.read_text(encoding="utf-8")) for p in sorted(directory.glob("*.md"))]


def plain_text(text: str) -> str:
    """Drop the **bold** and `code` markers for places that show plain text."""
    return re.sub(r"\*\*(.+?)\*\*|`([^`]+)`", lambda m: m.group(1) or m.group(2), text)


def material_file_name(guide: Guide, topic: GuideTopic) -> str:
    return f"{GUIDE_FILE_PREFIX}-{guide.slug}-{topic.slug}.pdf"


# ---------------------------------------------------------------------------
# PDF rendering
# ---------------------------------------------------------------------------

def _styles() -> Dict[str, ParagraphStyle]:
    base = dict(fontName="Helvetica", fontSize=10, leading=15, textColor=BODY)
    return {
        "brand": ParagraphStyle("brand", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=ACCENT),
        "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=22, leading=27, textColor=INK, spaceAfter=4),
        "meta": ParagraphStyle("meta", fontName="Helvetica", fontSize=9, leading=13, textColor=MUTED, spaceAfter=10),
        "summary": ParagraphStyle("summary", **{**base, "fontSize": 11, "leading": 16, "textColor": INK}, spaceAfter=6),
        "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=INK, spaceBefore=14, spaceAfter=6),
        "body": ParagraphStyle("body", **base, spaceAfter=6),
        "bullet": ParagraphStyle("bullet", **base, leftIndent=12, bulletIndent=2, spaceAfter=3),
        "question": ParagraphStyle("question", **{**base, "fontName": "Helvetica-Bold", "textColor": INK}, spaceBefore=6, spaceAfter=2),
        "answer": ParagraphStyle("answer", **base, leftIndent=10, spaceAfter=4),
        "code": ParagraphStyle("code", fontName="Courier", fontSize=8.5, leading=11.5, textColor=INK),
        "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=9, leading=12, textColor=BODY),
        "cellhead": ParagraphStyle("cellhead", fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=INK),
    }


def _inline(text: str) -> str:
    """Escape text and turn **bold** and `code` markers into ReportLab markup."""
    out = escape(text)
    out = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", out)
    out = re.sub(r"`([^`]+)`", r'<font face="Courier">\1</font>', out)
    return out


def _code_block(code: str, styles) -> Table:
    block = Table([[Preformatted(code, styles["code"])]], colWidths=["100%"])
    block.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
        ("BOX", (0, 0), (-1, -1), 0.5, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return block


def _table(rows: List[str], styles) -> Table:
    cells = []
    for row in rows:
        parts = [c.strip() for c in row.strip().strip("|").split("|")]
        cells.append(parts)
    header, data = cells[0], [r for r in cells[2:]]
    grid = [[Paragraph(_inline(c), styles["cellhead"]) for c in header]]
    grid += [[Paragraph(_inline(c), styles["cell"]) for c in r] for r in data]
    table = Table(grid, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), CODE_BG),
        ("GRID", (0, 0), (-1, -1), 0.5, RULE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]))
    return table


def _section_flowables(name: str, text: str, styles) -> list:
    flow: list = []
    lines = text.split("\n")
    i = 0
    paragraph: List[str] = []

    def flush():
        if paragraph:
            flow.append(Paragraph(_inline(" ".join(paragraph)), styles["body"]))
            paragraph.clear()

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if stripped.startswith("```"):
            flush()
            code: List[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            flow.append(_code_block("\n".join(code), styles))
            flow.append(Spacer(1, 6))
        elif stripped.startswith("|"):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            flow.append(_table(rows, styles))
            flow.append(Spacer(1, 6))
            continue
        elif stripped.startswith("**Q:") and name == "Interview questions":
            flush()
            question = stripped.strip("*").strip()
            answer = ""
            if i + 1 < len(lines) and lines[i + 1].strip().startswith("A:"):
                answer = lines[i + 1].strip()[2:].strip()
                i += 1
            flow.append(KeepTogether([
                Paragraph(_inline(question), styles["question"]),
                Paragraph(_inline(answer), styles["answer"]),
            ]))
        elif re.match(r"^(- |\d+\. )", stripped):
            flush()
            marker = "•" if stripped.startswith("- ") else stripped.split(" ", 1)[0]
            content = stripped.split(" ", 1)[1]
            flow.append(Paragraph(_inline(content), styles["bullet"], bulletText=marker))
        elif not stripped:
            flush()
        else:
            paragraph.append(stripped)
        i += 1
    flush()
    return flow


def _page_decorations(guide: Guide, topic_label: str):
    def draw(canvas, doc):
        canvas.saveState()
        width, height = doc.pagesize
        canvas.setStrokeColor(RULE)
        canvas.setLineWidth(0.5)
        canvas.line(doc.leftMargin, height - 14 * mm, width - doc.rightMargin, height - 14 * mm)
        canvas.setFont("Helvetica-Bold", 8)
        canvas.setFillColor(ACCENT)
        canvas.drawString(doc.leftMargin, height - 12 * mm, "AspirePath")
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTED)
        canvas.drawRightString(width - doc.rightMargin, height - 12 * mm, f"{guide.role}: {topic_label}")
        canvas.line(doc.leftMargin, 14 * mm, width - doc.rightMargin, 14 * mm)
        canvas.drawString(doc.leftMargin, 10 * mm, f"Version {guide.version}, reviewed {guide.reviewed}")
        canvas.drawRightString(width - doc.rightMargin, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()
    return draw


def _topic_flowables(guide: Guide, topic: GuideTopic, styles) -> list:
    flow = [
        Paragraph(f"{escape(guide.role).upper()} PLACEMENT GUIDE", styles["brand"]),
        Spacer(1, 4),
        Paragraph(_inline(topic.name), styles["title"]),
        Paragraph(f"Difficulty: {topic.difficulty}", styles["meta"]),
        Paragraph(_inline(topic.summary), styles["summary"]),
    ]
    for section in SECTION_NAMES:
        flow.append(Paragraph(section, styles["h2"]))
        flow.extend(_section_flowables(section, topic.sections[section], styles))
    return flow


def _build(guide: Guide, label: str, flow: list, title: str) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=22 * mm,
        bottomMargin=22 * mm,
        title=title,
        author="AspirePath",
        subject=f"{guide.role} placement preparation",
        creator="AspirePath",
    )
    decorate = _page_decorations(guide, label)
    doc.build(flow, onFirstPage=decorate, onLaterPages=decorate)
    return buffer.getvalue()


def render_topic_pdf(guide: Guide, topic: GuideTopic) -> bytes:
    styles = _styles()
    return _build(guide, topic.name, _topic_flowables(guide, topic, styles), f"{guide.role}: {topic.name}")


def render_guide_pdf(guide: Guide) -> bytes:
    """Render the whole guide as one PDF, one topic after another."""
    from reportlab.platypus import PageBreak

    styles = _styles()
    flow: list = [
        Paragraph("ASPIREPATH", styles["brand"]),
        Spacer(1, 4),
        Paragraph(_inline(guide.title), styles["title"]),
        Paragraph(f"Version {guide.version}, reviewed {guide.reviewed}", styles["meta"]),
        Paragraph(_inline(guide.description), styles["summary"]),
        Paragraph("Topics", styles["h2"]),
    ]
    for idx, topic in enumerate(guide.topics, 1):
        flow.append(Paragraph(f"{idx}. {_inline(topic.name)} ({topic.difficulty})", styles["body"]))
    for topic in guide.topics:
        flow.append(PageBreak())
        flow.extend(_topic_flowables(guide, topic, styles))
    return _build(guide, "Complete guide", flow, guide.title)


# ---------------------------------------------------------------------------
# Seeding
# ---------------------------------------------------------------------------

async def seed_placement_guides(session, guides: Optional[List[Guide]] = None) -> Dict[str, int]:
    """Create roles, topics and published PDF materials for every guide.

    Safe to run many times: anything that already exists is kept, so admin
    edits to names, order or publish state are never overwritten.
    """
    from sqlalchemy import func, select

    from app.models.placement_preparation import PreparationMaterial, PreparationRole, PreparationTopic

    guides = guides if guides is not None else load_guides()
    created = {"roles": 0, "topics": 0, "materials": 0}

    max_order = (await session.execute(select(func.max(PreparationRole.display_order)))).scalar() or 0
    for guide in guides:
        role = (await session.execute(
            select(PreparationRole).where(PreparationRole.slug == guide.slug)
        )).scalars().first()
        if role is None:
            max_order += 1
            role = PreparationRole(
                name=guide.role,
                slug=guide.slug,
                icon_name=guide.icon,
                description=guide.description,
                display_order=max_order,
                is_active=True,
            )
            session.add(role)
            await session.flush()
            created["roles"] += 1

        topics = (await session.execute(
            select(PreparationTopic).where(PreparationTopic.role_id == role.id)
        )).scalars().all()
        by_slug = {t.slug: t for t in topics}
        next_topic_order = max((t.display_order for t in topics), default=0)

        existing_files = set((await session.execute(
            select(PreparationMaterial.file_name).where(PreparationMaterial.role_id == role.id)
        )).scalars().all())

        for topic_data in guide.topics:
            # Reuse a topic with the same name, or an older catalog topic the guide
            # says it covers (for example "OOP"), instead of adding a near duplicate.
            topic = next(
                (by_slug[s] for s in [topic_data.slug, *map(slugify, topic_data.matches)] if s in by_slug),
                None,
            )
            if topic is None:
                next_topic_order += 1
                topic = PreparationTopic(
                    role_id=role.id,
                    name=topic_data.name,
                    slug=topic_data.slug,
                    description=plain_text(topic_data.summary),
                    display_order=next_topic_order,
                )
                session.add(topic)
                await session.flush()
                by_slug[topic.slug] = topic
                created["topics"] += 1

            file_name = material_file_name(guide, topic_data)
            if file_name in existing_files:
                continue
            pdf = render_topic_pdf(guide, topic_data)
            session.add(PreparationMaterial(
                role_id=role.id,
                topic_id=topic.id,
                title=f"{topic_data.name}: {guide.role} Guide",
                description=plain_text(topic_data.summary),
                file_path=f"seed/{file_name}",
                file_name=file_name,
                file_content=pdf,
                file_size_bytes=len(pdf),
                page_count=_page_count(pdf),
                is_published=True,
                download_count=0,
                difficulty=topic_data.difficulty,
            ))
            existing_files.add(file_name)
            created["materials"] += 1

    await session.commit()
    logger.info("Placement guides seeded: %s", created)
    return created


def _page_count(pdf: bytes) -> int:
    try:
        from pypdf import PdfReader

        return max(1, len(PdfReader(BytesIO(pdf)).pages))
    except Exception:
        return max(1, pdf.count(b"/Type /Page") - pdf.count(b"/Type /Pages"))
