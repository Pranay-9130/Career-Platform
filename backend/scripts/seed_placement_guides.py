"""Seed the developer-written placement guides as published PDF materials.

Run from backend: py scripts/seed_placement_guides.py
Add --export DIR to also write every topic PDF and one full guide PDF per role.
Safe to run again: existing roles, topics and materials are kept.
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import AsyncSessionLocal, engine
from app.services.placement_guides import (
    load_guides,
    material_file_name,
    render_guide_pdf,
    render_topic_pdf,
    seed_placement_guides,
)


def export(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for guide in load_guides():
        (directory / f"aspirepath-{guide.slug}-complete-guide.pdf").write_bytes(render_guide_pdf(guide))
        for topic in guide.topics:
            (directory / material_file_name(guide, topic)).write_bytes(render_topic_pdf(guide, topic))
    print(f"PDFs written to {directory}")


async def main(export_dir: Path | None) -> None:
    if export_dir:
        export(export_dir)
        return
    async with AsyncSessionLocal() as session:
        created = await seed_placement_guides(session)
    await engine.dispose()
    print(f"Created {created['roles']} roles, {created['topics']} topics, {created['materials']} materials.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="write PDFs to this folder instead of seeding")
    args = parser.parse_args()
    asyncio.run(main(args.export))
