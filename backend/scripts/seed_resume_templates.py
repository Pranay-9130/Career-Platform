"""Add the six built-in resume templates (PDF, Word and preview) to the template catalog.

Run from backend: py scripts/seed_resume_templates.py
Add --export DIR to only write the files to a folder for review.
Safe to run again: templates already in the catalog (including admin edits) are kept.
The files are stored under the first active admin account, like an admin upload.
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.api.routes.admin import ensure_templates_catalog_loaded, persist_templates_catalog
from app.api.routes.resumes import AVAILABLE_TEMPLATES
from app.core.database import AsyncSessionLocal, engine
from app.models.user import User, UserRole
from app.services.resume_template_library import TEMPLATES, build_files, seed_library


def export(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for t in TEMPLATES:
        for ext, content in build_files(t).items():
            (directory / f"{t.id}.{ext}").write_bytes(content)
    print(f"Files written to {directory}")


async def main(export_dir: Path | None) -> None:
    if export_dir:
        export(export_dir)
        return
    async with AsyncSessionLocal() as session:
        admin = (await session.execute(
            select(User).where(User.role == UserRole.ADMIN, User.is_active.is_(True)).order_by(User.created_at).limit(1)
        )).scalar_one_or_none()
        if admin is None:
            print("No active admin account found. Create one first.")
            return
        await ensure_templates_catalog_loaded(session)
        added, ids = await seed_library(session, admin.id, AVAILABLE_TEMPLATES)
        await session.commit()
        if added:
            await persist_templates_catalog(session, admin.id)
    await engine.dispose()
    print(f"Added {added} templates: {', '.join(ids) or 'none (all present)'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="write the files to this folder instead of seeding")
    args = parser.parse_args()
    asyncio.run(main(args.export))
