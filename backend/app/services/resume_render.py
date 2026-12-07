"""
Resume builder rendering.

One block model drives every output: the PDF, the DOCX and the plain text
the ATS analyzer reads. The frontend preview (frontend/src/utils/resumeDocument.js)
builds the same blocks from the same rules, so what a student sees is what
they download. Keep the two in step when changing either.

All layouts are single column and use real text only: no tables, columns
or images carry content, which keeps them readable by applicant tracking
systems.
"""
from __future__ import annotations

import io
import re
import unicodedata
from typing import Any, Dict, Iterable, List, Optional

from app.services.skill_categorizer import categorize_skills

SECTION_KEYS = [
    "summary",
    "education",
    "experience",
    "internships",
    "projects",
    "skills",
    "certifications",
    "achievements",
]
SECTION_TITLES = {
    "summary": "Summary",
    "education": "Education",
    "experience": "Experience",
    "internships": "Internships",
    "projects": "Projects",
    "skills": "Skills",
    "certifications": "Certifications",
    "achievements": "Achievements",
}

PERSONAL_FIELDS = [
    "full_name",
    "headline",
    "email",
    "phone",
    "location",
    "linkedin",
    "github",
    "portfolio",
]

# Server managed keys kept inside personal_info by the ATS analyzer.
SERVER_PERSONAL_KEYS = [
    "latest_ats_score",
    "latest_ats_date",
    "latest_health_score",
    "latest_health_date",
    "uploaded_filename",
]

DEFAULT_TEMPLATE = "classic"

# Layout settings shared with the preview. Sizes are in points.
TEMPLATES: Dict[str, Dict[str, Any]] = {
    "classic": {
        "name": "Classic ATS",
        "serif": True,
        "align": "center",
        "margin": 0.6,
        "name_size": 20,
        "heading_size": 11,
        "body_size": 10.5,
        "leading": 1.3,
        "accent": "#111827",
        "muted": "#4B5563",
        "rule": "#111827",
        "heading_upper": True,
        "section_gap": 10,
        "entry_gap": 6,
    },
    "modern": {
        "name": "Modern Professional",
        "serif": False,
        "align": "left",
        "margin": 0.6,
        "name_size": 22,
        "heading_size": 10.5,
        "body_size": 10,
        "leading": 1.35,
        "accent": "#1D4ED8",
        "muted": "#475569",
        "rule": "#CBD5E1",
        "heading_upper": True,
        "section_gap": 11,
        "entry_gap": 6,
    },
    "technical": {
        "name": "Technical",
        "serif": False,
        "align": "left",
        "margin": 0.5,
        "name_size": 16,
        "heading_size": 9.5,
        "body_size": 9,
        "leading": 1.25,
        "accent": "#0F172A",
        "muted": "#475569",
        "rule": "#94A3B8",
        "heading_upper": True,
        "section_gap": 7,
        "entry_gap": 4,
    },
}

TEMPLATE_ALIASES = {
    "classic-tech": "classic",
    "template-1": "classic",
    "research-academic": "classic",
    "template-3": "classic",
    "modern-minimal": "modern",
    "template-2": "modern",
    "compact": "technical",
    "compact-dense": "technical",
    "template-4": "technical",
}


def resolve_template(template_id: Optional[str]) -> str:
    key = str(template_id or "").strip().lower()
    if key in TEMPLATES:
        return key
    return TEMPLATE_ALIASES.get(key, DEFAULT_TEMPLATE)


def normalize_section_order(order: Any) -> List[str]:
    result: List[str] = []
    if isinstance(order, list):
        for key in order:
            if isinstance(key, str) and key in SECTION_KEYS and key not in result:
                result.append(key)
    for key in SECTION_KEYS:
        if key not in result:
            result.append(key)
    return result


# ---------------------------------------------------------------------------
# Coercion of stored JSON (tolerant of legacy rows)
# ---------------------------------------------------------------------------

def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (list, tuple)):
        return ", ".join(_text(v) for v in value if _text(v))
    return str(value).strip()


def _bullets(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, str):
        items = value.split("\n")
    elif isinstance(value, list):
        items = value
    else:
        items = [value]
    # Empty bullets are kept so a half-typed entry survives autosave; render skips them.
    return [_text(b) for b in items]


def _skills(value: Any) -> List[str]:
    out: List[str] = []
    if isinstance(value, dict):
        for items in value.values():
            out.extend(_skills(items if isinstance(items, list) else [items]))
        return out
    if isinstance(value, str):
        value = value.split(",")
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                out.extend(_skills(item.get("items") or item.get("skills") or item.get("name") or []))
            else:
                t = _text(item)
                if t:
                    out.append(t)
    return out


_ENTRY_FIELDS = {
    "education": ["institution", "degree", "location", "start_date", "end_date", "gpa", "highlights"],
    "experience": ["role", "company", "location", "start_date", "end_date"],
    "internships": ["role", "company", "location", "start_date", "end_date"],
    "projects": ["name", "tech_stack", "link"],
    "certifications": ["name", "issuer", "date", "link"],
    "achievements": ["title", "date", "details"],
}
_HAS_BULLETS = {"experience", "internships", "projects"}
_HAS_CURRENT = {"experience", "internships"}


def _entries(section: str, value: Any) -> List[Dict[str, Any]]:
    if not isinstance(value, list):
        return []
    out: List[Dict[str, Any]] = []
    for raw in value:
        if not isinstance(raw, dict):
            continue
        item: Dict[str, Any] = {"id": _text(raw.get("id"))[:64]}
        for field in _ENTRY_FIELDS[section]:
            item[field] = _text(raw.get(field))
        if section in _HAS_CURRENT:
            item["current"] = bool(raw.get("current"))
        if section in _HAS_BULLETS:
            item["bullets"] = _bullets(raw.get("bullets"))
        out.append(item)
    return out


def coerce_document(data: Dict[str, Any]) -> Dict[str, Any]:
    """Turns stored or posted resume JSON into the canonical builder shape."""
    personal_raw = data.get("personal_info") or {}
    if not isinstance(personal_raw, dict):
        personal_raw = {}
    personal = {field: _text(personal_raw.get(field)) for field in PERSONAL_FIELDS}
    return {
        "personal_info": personal,
        "summary": _text(data.get("summary")),
        "education": _entries("education", data.get("education")),
        "experience": _entries("experience", data.get("experience")),
        "internships": _entries("internships", data.get("internships")),
        "projects": _entries("projects", data.get("projects")),
        "skills": _skills(data.get("skills")),
        "certifications": _entries("certifications", data.get("certifications")),
        "achievements": _entries("achievements", data.get("achievements")),
        "section_order": normalize_section_order(data.get("section_order")),
        "template_id": resolve_template(data.get("template_id")),
    }


# ---------------------------------------------------------------------------
# Block model
# ---------------------------------------------------------------------------

_WS = re.compile(r"\s+")


def clean(value: Any) -> str:
    return _WS.sub(" ", _text(value)).strip()


def display_link(value: Any) -> str:
    text = clean(value)
    text = re.sub(r"^https?://", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^www\.", "", text, flags=re.IGNORECASE)
    return text.rstrip("/")


def join_parts(parts: Iterable[str], sep: str = " | ") -> str:
    return sep.join(p for p in parts if p)


def date_range(start: Any, end: Any, current: bool = False) -> str:
    start_t = clean(start)
    end_t = "Present" if current else clean(end)
    if start_t and end_t:
        return f"{start_t} - {end_t}"
    return start_t or end_t


def _entry_blocks(title: str, subtitle: str, meta: str) -> List[Dict[str, str]]:
    if not title and subtitle:
        title, subtitle = subtitle, ""
    if not (title or subtitle or meta):
        return []
    return [{"kind": "entry", "title": title, "subtitle": subtitle, "meta": meta}]


def _bullet_blocks(bullets: List[str]) -> List[Dict[str, str]]:
    return [{"kind": "bullet", "text": clean(b)} for b in bullets or [] if clean(b)]


def _section_blocks(key: str, doc: Dict[str, Any]) -> List[Dict[str, str]]:
    blocks: List[Dict[str, str]] = []
    if key == "summary":
        if clean(doc["summary"]):
            blocks.append({"kind": "paragraph", "text": clean(doc["summary"])})
    elif key == "education":
        for e in doc["education"]:
            gpa = clean(e.get("gpa"))
            meta = join_parts([
                clean(e.get("location")),
                date_range(e.get("start_date"), e.get("end_date")),
                f"GPA: {gpa}" if gpa else "",
            ])
            entry = _entry_blocks(clean(e.get("degree")), clean(e.get("institution")), meta)
            highlights = clean(e.get("highlights"))
            if entry or highlights:
                blocks.extend(entry)
                if highlights:
                    blocks.append({"kind": "paragraph", "text": highlights})
    elif key in ("experience", "internships"):
        for e in doc[key]:
            meta = join_parts([
                clean(e.get("location")),
                date_range(e.get("start_date"), e.get("end_date"), bool(e.get("current"))),
            ])
            entry = _entry_blocks(clean(e.get("role")), clean(e.get("company")), meta)
            bullets = _bullet_blocks(e.get("bullets"))
            if entry or bullets:
                blocks.extend(entry)
                blocks.extend(bullets)
    elif key == "projects":
        for p in doc["projects"]:
            meta = join_parts([clean(p.get("tech_stack")), display_link(p.get("link"))])
            entry = _entry_blocks(clean(p.get("name")), "", meta)
            bullets = _bullet_blocks(p.get("bullets"))
            if entry or bullets:
                blocks.extend(entry)
                blocks.extend(bullets)
    elif key == "skills":
        for label, items in categorize_skills(doc["skills"]):
            text = ", ".join(clean(i) for i in items if clean(i))
            if text:
                blocks.append({"kind": "skills", "label": label, "text": text})
    elif key == "certifications":
        for c in doc["certifications"]:
            meta = join_parts([clean(c.get("date")), display_link(c.get("link"))])
            blocks.extend(_entry_blocks(clean(c.get("name")), clean(c.get("issuer")), meta))
    elif key == "achievements":
        for a in doc["achievements"]:
            details = clean(a.get("details"))
            blocks.extend(_entry_blocks(clean(a.get("title")), "", clean(a.get("date"))))
            if details:
                blocks.append({"kind": "paragraph", "text": details})
    return blocks


def build_blocks(data: Dict[str, Any]) -> List[Dict[str, str]]:
    doc = coerce_document(data)
    p = doc["personal_info"]
    blocks: List[Dict[str, str]] = []
    if clean(p["full_name"]):
        blocks.append({"kind": "name", "text": clean(p["full_name"])})
    if clean(p["headline"]):
        blocks.append({"kind": "headline", "text": clean(p["headline"])})
    contact = join_parts([
        clean(p["email"]),
        clean(p["phone"]),
        clean(p["location"]),
        display_link(p["linkedin"]),
        display_link(p["github"]),
        display_link(p["portfolio"]),
    ])
    if contact:
        blocks.append({"kind": "contact", "text": contact})
    for key in doc["section_order"]:
        body = _section_blocks(key, doc)
        if body:
            blocks.append({"kind": "heading", "text": SECTION_TITLES[key]})
            blocks.extend(body)
    return blocks


def blocks_to_text(blocks: List[Dict[str, str]]) -> str:
    """Plain text version of the resume, the same lines the preview shows."""
    lines: List[str] = []
    for b in blocks:
        kind = b["kind"]
        if kind == "heading":
            lines.append(b["text"].upper())
        elif kind == "entry":
            lines.append(join_parts([b["title"], b["subtitle"]], ", "))
            if b["meta"]:
                lines.append(b["meta"])
        elif kind == "bullet":
            lines.append(f"- {b['text']}")
        elif kind == "skills":
            lines.append(f"{b['label']}: {b['text']}" if b["label"] else b["text"])
        else:
            lines.append(b["text"])
    return "\n".join(lines)


def safe_filename(name: str, ext: str) -> str:
    # Keep vowel signs and other combining marks, or names such as Hindi ones break apart.
    text = unicodedata.normalize("NFC", name or "")
    base = "".join(
        c for c in text if c.isalnum() or unicodedata.category(c).startswith("M") or c in (" ", "_", "-")
    ).strip()
    base = re.sub(r"\s+", "_", base).strip("_-") or "Resume"
    return f"{base[:60]}_Resume.{ext}"


# ---------------------------------------------------------------------------
# PDF (reportlab)
# ---------------------------------------------------------------------------

# The PDF uses the standard Type 1 fonts, which only cover Western European
# characters (WinAnsi). Anything else, such as emoji or Devanagari, would print
# as black boxes, so it is left out of the PDF. The DOCX keeps every character.
_PDF_REPLACEMENTS = {"₹": "Rs "}


def pdf_safe_text(value: Any) -> str:
    text = unicodedata.normalize("NFC", str(value or ""))
    for old, new in _PDF_REPLACEMENTS.items():
        text = text.replace(old, new)
    kept = []
    for ch in text:
        try:
            ch.encode("cp1252")
            kept.append(ch)
        except UnicodeEncodeError:
            # Accented letters outside the set fall back to their base letter.
            kept.append(unicodedata.normalize("NFKD", ch).encode("cp1252", "ignore").decode("cp1252"))
    return re.sub(r"[ 	]{2,}", " ", "".join(kept)).strip()


def render_pdf(data: Dict[str, Any]) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import HRFlowable, KeepTogether, Paragraph, SimpleDocTemplate, Spacer

    from app.services.pdf_generator import NumberedCanvas, escape_xml

    template_id = resolve_template(data.get("template_id"))
    t = TEMPLATES[template_id]
    blocks = [
        {k: (v if k == "kind" else pdf_safe_text(v)) for k, v in b.items()}
        for b in build_blocks(data)
    ]

    regular = "Times-Roman" if t["serif"] else "Helvetica"
    bold = "Times-Bold" if t["serif"] else "Helvetica-Bold"
    italic = "Times-Italic" if t["serif"] else "Helvetica-Oblique"
    accent = colors.HexColor(t["accent"])
    muted = colors.HexColor(t["muted"])
    body_color = colors.HexColor("#111827")
    header_align = TA_CENTER if t["align"] == "center" else TA_LEFT
    size = t["body_size"]
    leading = size * t["leading"]

    styles = {
        "name": ParagraphStyle("n", fontName=bold, fontSize=t["name_size"], leading=t["name_size"] * 1.2,
                               textColor=body_color, alignment=header_align),
        "headline": ParagraphStyle("h", fontName=regular, fontSize=size + 1, leading=(size + 1) * 1.3,
                                   textColor=muted, alignment=header_align, spaceBefore=2),
        "contact": ParagraphStyle("c", fontName=regular, fontSize=size - 0.5, leading=(size - 0.5) * 1.35,
                                  textColor=muted, alignment=header_align, spaceBefore=3),
        "heading": ParagraphStyle("s", fontName=bold, fontSize=t["heading_size"],
                                  leading=t["heading_size"] * 1.25, textColor=accent),
        "entry": ParagraphStyle("e", fontName=regular, fontSize=size, leading=leading, textColor=body_color),
        "meta": ParagraphStyle("m", fontName=italic, fontSize=size - 0.5, leading=(size - 0.5) * t["leading"],
                               textColor=muted),
        "body": ParagraphStyle("b", fontName=regular, fontSize=size, leading=leading, textColor=body_color,
                               spaceBefore=1),
        "bullet": ParagraphStyle("u", fontName=regular, fontSize=size, leading=leading, textColor=body_color,
                                 leftIndent=12, bulletIndent=2, spaceBefore=1),
    }

    story: List[Any] = []
    first_heading = True
    entry: List[Any] = []

    def flush_entry():
        nonlocal entry
        if entry:
            story.append(KeepTogether(entry))
            entry = []

    for b in blocks:
        kind = b["kind"]
        if kind == "heading":
            flush_entry()
            story.append(Spacer(1, t["section_gap"] if not first_heading else t["section_gap"] * 0.8))
            first_heading = False
            text = b["text"].upper() if t["heading_upper"] else b["text"]
            story.append(KeepTogether([
                Paragraph(escape_xml(text), styles["heading"]),
                HRFlowable(width="100%", thickness=0.8, color=colors.HexColor(t["rule"]),
                           spaceBefore=2, spaceAfter=4),
            ]))
        elif kind == "entry":
            flush_entry()
            line = f"<font name='{bold}'>{escape_xml(b['title'])}</font>"
            if b["subtitle"]:
                line += f", {escape_xml(b['subtitle'])}"
            entry = [Spacer(1, t["entry_gap"] * 0.5), Paragraph(line, styles["entry"])]
            if b["meta"]:
                entry.append(Paragraph(escape_xml(b["meta"]), styles["meta"]))
        elif kind == "bullet":
            para = Paragraph(escape_xml(b["text"]), styles["bullet"], bulletText="•")
            if entry:
                entry.append(para)
                flush_entry()
            else:
                story.append(para)
        elif kind == "skills":
            flush_entry()
            label = f"<font name='{bold}'>{escape_xml(b['label'])}:</font> " if b["label"] else ""
            story.append(Paragraph(label + escape_xml(b["text"]), styles["body"]))
        else:
            if kind == "paragraph" and entry:
                entry.append(Paragraph(escape_xml(b["text"]), styles["body"]))
                continue
            flush_entry()
            story.append(Paragraph(escape_xml(b["text"]), styles.get(kind, styles["body"])))
    flush_entry()

    if not story:
        story.append(Paragraph("", styles["body"]))

    personal = coerce_document(data)["personal_info"]
    full_name = clean(personal["full_name"]) or "Resume"
    metadata = {
        "title": f"{full_name} Resume",
        "author": full_name,
        "subject": clean(personal["headline"]) or "Resume",
        "keywords": ", ".join(_skills(data.get("skills"))[:20]),
    }

    margin = t["margin"] * inch
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, leftMargin=margin, rightMargin=margin,
                            topMargin=margin, bottomMargin=margin, title=metadata["title"],
                            author=full_name)

    def canvas_maker(*args, **kwargs):
        kwargs["doc_metadata"] = metadata
        return NumberedCanvas(*args, **kwargs)

    doc.build(story, canvasmaker=canvas_maker)
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# DOCX (python-docx)
# ---------------------------------------------------------------------------

def render_docx(data: Dict[str, Any]) -> bytes:
    import docx
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Inches, Pt, RGBColor

    template_id = resolve_template(data.get("template_id"))
    t = TEMPLATES[template_id]
    blocks = build_blocks(data)

    font_name = "Times New Roman" if t["serif"] else "Arial"
    size = t["body_size"]

    def rgb(hex_color: str) -> RGBColor:
        return RGBColor.from_string(hex_color.lstrip("#").upper())

    document = docx.Document()
    for section in document.sections:
        section.page_width = Inches(8.5)
        section.page_height = Inches(11)
        section.left_margin = section.right_margin = Inches(t["margin"])
        section.top_margin = section.bottom_margin = Inches(t["margin"])

    normal = document.styles["Normal"]
    normal.font.name = font_name
    normal.font.size = Pt(size)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), font_name)
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.line_spacing = t["leading"] * 0.86

    header_align = WD_ALIGN_PARAGRAPH.CENTER if t["align"] == "center" else WD_ALIGN_PARAGRAPH.LEFT

    def para(space_before: float = 0.0, align=None, style=None):
        p = document.add_paragraph(style=style)
        p.paragraph_format.space_before = Pt(space_before)
        if align is not None:
            p.alignment = align
        return p

    def run(p, text: str, *, bold=False, italic=False, color=None, pt=None):
        r = p.add_run(text)
        r.bold = bold
        r.italic = italic
        r.font.name = font_name
        if color:
            r.font.color.rgb = rgb(color)
        if pt:
            r.font.size = Pt(pt)
        return r

    def bottom_border(p, color: str):
        p_pr = p._p.get_or_add_pPr()
        borders = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), "6")
        bottom.set(qn("w:space"), "1")
        bottom.set(qn("w:color"), color.lstrip("#").upper())
        borders.append(bottom)
        p_pr.append(borders)

    first_heading = True
    for b in blocks:
        kind = b["kind"]
        if kind == "name":
            run(para(align=header_align), b["text"], bold=True, pt=t["name_size"], color="#111827")
        elif kind == "headline":
            run(para(2, header_align), b["text"], color=t["muted"], pt=size + 1)
        elif kind == "contact":
            run(para(3, header_align), b["text"], color=t["muted"], pt=size - 0.5)
        elif kind == "heading":
            p = para(t["section_gap"] * (0.8 if first_heading else 1))
            first_heading = False
            p.paragraph_format.space_after = Pt(4)
            p.paragraph_format.keep_with_next = True
            text = b["text"].upper() if t["heading_upper"] else b["text"]
            run(p, text, bold=True, color=t["accent"], pt=t["heading_size"])
            bottom_border(p, t["rule"])
        elif kind == "entry":
            p = para(t["entry_gap"] * 0.5)
            p.paragraph_format.keep_with_next = True
            run(p, b["title"], bold=True)
            if b["subtitle"]:
                run(p, f", {b['subtitle']}")
            if b["meta"]:
                m = para()
                m.paragraph_format.keep_with_next = True
                run(m, b["meta"], italic=True, color=t["muted"], pt=size - 0.5)
        elif kind == "bullet":
            p = para(1, style="List Bullet")
            run(p, b["text"])
        elif kind == "skills":
            p = para(1)
            if b["label"]:
                run(p, f"{b['label']}: ", bold=True)
            run(p, b["text"])
        else:
            run(para(1), b["text"])

    personal = coerce_document(data)["personal_info"]
    full_name = clean(personal["full_name"]) or "Resume"
    document.core_properties.title = f"{full_name} Resume"
    document.core_properties.author = full_name

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
