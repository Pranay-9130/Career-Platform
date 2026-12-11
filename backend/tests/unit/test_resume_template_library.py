import io
import zipfile

import pymupdf
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base
from app.models.stored_archive import StoredArchive
from app.models.user import User, UserRole
from app.services import resume_template_library as lib


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


def test_six_templates_with_names_categories_and_descriptions():
    assert len(lib.TEMPLATES) == 6
    assert {t.category for t in lib.TEMPLATES} >= {"Professional", "Modern", "Minimal", "Technical", "Single Page"}
    for t in lib.TEMPLATES:
        assert t.name and t.description and t.best_for
        assert "—" not in t.description and "–" not in t.description


@pytest.mark.parametrize("template", lib.TEMPLATES, ids=lambda t: t.id)
def test_each_template_builds_readable_pdf_word_and_preview(template):
    files = lib.build_files(template)
    with pymupdf.open(stream=files["pdf"], filetype="pdf") as pdf:
        text = pdf[0].get_text()
        assert "Your Name" in text and template.sections[0].heading.lower() in text.lower()
        if template.one_page:
            assert pdf.page_count == 1
        assert abs(pdf[0].rect.width - 595.3) < 1
    with zipfile.ZipFile(io.BytesIO(files["docx"])) as z:
        assert "word/document.xml" in z.namelist()
        assert b"Your Name" in z.read("word/document.xml")
    assert files["png"].startswith(b"\x89PNG")


@pytest.mark.asyncio
async def test_seed_adds_six_then_nothing_and_keeps_admin_edits(db_session):
    admin = User(email="admin@example.com", hashed_password="x", full_name="Admin", role=UserRole.ADMIN, is_active=True)
    db_session.add(admin)
    await db_session.commit()
    catalog = [{"id": "modern-accent", "name": "Edited by admin"}]
    added, ids = await lib.seed_library(db_session, admin.id, catalog)
    await db_session.commit()
    assert added == 5 and "modern-accent" not in ids
    assert catalog[0]["name"] == "Edited by admin"
    keys = set((await db_session.execute(select(StoredArchive.storage_key))).scalars().all())
    assert lib.storage_key("fresher-one-page", "docx") in keys
    entry = next(item for item in catalog if item["id"] == "fresher-one-page")
    assert entry["docx_download_url"].endswith(".docx") and entry["download_url"].endswith(".pdf")
    assert (await lib.seed_library(db_session, admin.id, catalog))[0] == 0
