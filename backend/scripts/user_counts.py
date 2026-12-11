"""Read-only account breakdown, to explain why two user totals differ (for example 120 vs 94).

Run from backend with the production DATABASE_URL set: py scripts/user_counts.py
It only runs SELECT queries and prints counts. No names or emails are printed.
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, select

from app.core.database import AsyncSessionLocal, engine
from app.models.user import User

TEST_DOMAINS = ("example.com", "test.com", "mailinator.com")


async def main() -> None:
    async with AsyncSessionLocal() as db:
        total = (await db.execute(select(func.count(User.id)))).scalar_one()
        print(f"All user rows: {total}")
        rows = (await db.execute(
            select(User.role, User.is_active, User.is_verified, func.count(User.id))
            .group_by(User.role, User.is_active, User.is_verified)
            .order_by(User.role)
        )).all()
        print("\nrole | active | verified | count")
        for role, active, verified, count in rows:
            print(f"{getattr(role, 'value', role)} | {active} | {verified} | {count}")
        domain = func.lower(func.substr(User.email, func.instr(User.email, "@") + 1)) if engine.dialect.name == "sqlite" \
            else func.lower(func.split_part(User.email, "@", 2))
        test_accounts = (await db.execute(select(func.count(User.id)).where(domain.in_(TEST_DOMAINS)))).scalar_one()
        print(f"\nTest looking accounts ({', '.join(TEST_DOMAINS)}): {test_accounts}")
        for column in ("deletion_requested_at", "deleted_at", "anonymized_at"):
            if hasattr(User, column):
                count = (await db.execute(select(func.count(User.id)).where(getattr(User, column).is_not(None)))).scalar_one()
                print(f"Users with {column} set: {count}")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
