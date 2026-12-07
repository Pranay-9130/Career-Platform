"""Developer-written placement guides: sources parse, PDFs render, seeding is idempotent."""
from io import BytesIO

import pytest
import pytest_asyncio
from pypdf import PdfReader
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base
from app.models.placement_preparation import PreparationMaterial, PreparationRole, PreparationTopic
from app.services.placement_guides import (
    GUIDES_DIR,
    SECTION_NAMES,
    load_guides,
    parse_guide,
    plain_text,
    render_guide_pdf,
    render_topic_pdf,
    seed_placement_guides,
)

EXPECTED_SLUGS = {
    "python-developer",
    "java-developer",
    "data-analyst",
    "web-developer",
    "software-developer",
    "full-stack-developer",
}


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


def test_all_six_guides_parse_with_every_section():
    guides = load_guides()
    assert {g.slug for g in guides} == EXPECTED_SLUGS
    for guide in guides:
        assert len(guide.topics) >= 6, guide.slug
        for topic in guide.topics:
            for section in SECTION_NAMES:
                assert topic.sections[section].strip(), (guide.slug, topic.name, section)
            assert "**Q:" in topic.sections["Interview questions"]


def test_guide_sources_have_no_long_dashes():
    for path in GUIDES_DIR.glob("*.md"):
        text = path.read_text(encoding="utf-8")
        assert "–" not in text and "—" not in text, path.name


def test_parse_rejects_missing_section():
    text = (
        "---\nrole: X\nslug: x\nicon: Code\nversion: 1.0\nreviewed: 2026-12-07\ndescription: d\n---\n"
        "# X Guide\n\n## Topic\ndifficulty: Beginner\nSummary.\n\n### Learning objectives\n- a\n"
    )
    with pytest.raises(ValueError, match="missing"):
        parse_guide(text)


def test_parse_rejects_unknown_difficulty():
    text = (
        "---\nrole: X\nslug: x\nicon: Code\nversion: 1.0\nreviewed: 2026-12-07\ndescription: d\n---\n"
        "# X Guide\n\n## Topic\ndifficulty: Expert\nSummary.\n"
    )
    with pytest.raises(ValueError, match="difficulty"):
        parse_guide(text)


def test_topic_pdf_is_valid_with_selectable_text_and_page_numbers():
    guide = next(g for g in load_guides() if g.slug == "java-developer")
    pdf = render_topic_pdf(guide, guide.topics[0])
    assert pdf.startswith(b"%PDF")
    reader = PdfReader(BytesIO(pdf))
    first = reader.pages[0].extract_text()
    assert "AspirePath" in first
    assert guide.topics[0].name in first
    assert "Page 1" in first
    assert reader.metadata.title == f"{guide.role}: {guide.topics[0].name}"


def test_full_guide_pdf_lists_every_topic():
    guide = next(g for g in load_guides() if g.slug == "data-analyst")
    reader = PdfReader(BytesIO(render_guide_pdf(guide)))
    assert len(reader.pages) > len(guide.topics)
    cover = reader.pages[0].extract_text()
    for topic in guide.topics:
        assert topic.name in cover


@pytest.mark.asyncio
async def test_seed_creates_materials_once_and_keeps_existing_roles(db_session):
    existing = PreparationRole(name="Python Dev (renamed)", slug="python-developer", icon_name="Terminal",
                               display_order=1, is_active=True)
    db_session.add(existing)
    await db_session.flush()
    db_session.add(PreparationTopic(role_id=existing.id, name="OOP", slug="oop", display_order=1))
    await db_session.commit()

    guides = [g for g in load_guides() if g.slug in {"python-developer", "web-developer"}]
    first = await seed_placement_guides(db_session, guides)
    assert first["roles"] == 1  # web-developer is new, python-developer reused
    assert first["materials"] == sum(len(g.topics) for g in guides)

    second = await seed_placement_guides(db_session, guides)
    assert second == {"roles": 0, "topics": 0, "materials": 0}

    roles = (await db_session.execute(select(PreparationRole))).scalars().all()
    assert len(roles) == 2
    python = next(r for r in roles if r.slug == "python-developer")
    assert python.name == "Python Dev (renamed)"

    count = (await db_session.execute(select(func.count(PreparationMaterial.id)))).scalar()
    assert count == first["materials"]
    material = (await db_session.execute(select(PreparationMaterial).limit(1))).scalars().first()
    assert material.is_published and material.file_content.startswith(b"%PDF")
    assert material.difficulty in {"Beginner", "Intermediate", "Advanced"}

    topics = (await db_session.execute(
        select(PreparationTopic).where(PreparationTopic.role_id == python.id).order_by(PreparationTopic.display_order)
    )).scalars().all()
    python_guide = next(g for g in guides if g.slug == "python-developer")
    names = [t.name for t in topics]
    # The guide's OOP chapter lands on the existing "OOP" topic instead of a near duplicate.
    assert names[0] == "OOP" and "Object-Oriented Programming" not in names
    assert len(names) == len(python_guide.topics)
    oop_material = (await db_session.execute(
        select(PreparationMaterial).where(PreparationMaterial.topic_id == topics[0].id)
    )).scalars().one()
    assert oop_material.title.startswith("Object-Oriented Programming")


def test_plain_text_drops_markdown_markers():
    assert plain_text("the `collections` module and **dicts**") == "the collections module and dicts"


def test_matches_line_is_optional_and_parsed():
    guide = next(g for g in load_guides() if g.slug == "data-analyst")
    by_name = {t.name: t for t in guide.topics}
    assert by_name["Python for Data Analysis"].matches == ["Python", "Pandas"]
    assert by_name["Advanced SQL"].matches == []
    assert by_name["SQL Fundamentals"].summary.startswith("Selecting")
