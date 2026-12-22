from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

from app.core.database import Base
from app.models.user import User, UserRole
from app.models.skill_intelligence import StudentTargetRole
from app.models.platform_settings import PlatformSettings
from app.models.admin_tools import EmailOptOut
from app.services.preparation_reminders import dispatch_reminders


@pytest.mark.asyncio
async def test_reminder_opt_in_once_and_global_opt_out():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        user = User(email="reminder@example.com", hashed_password="not-a-real-password", full_name="Learner",
                    role=UserRole.STUDENT, is_active=True, is_verified=True)
        blocked = User(email="blocked@example.com", hashed_password="not-a-real-password", full_name="Learner",
                       role=UserRole.STUDENT, is_active=True, is_verified=True)
        db.add_all([user, blocked])
        await db.flush()
        for person in (user, blocked):
            db.add(StudentTargetRole(user_id=person.id, target_role="Python Developer", experience_level="Student",
                preferences={"preparation": {"email_reminders": True, "weekly_goal": 3, "utc_offset_minutes": 0}}))
        db.add(EmailOptOut(user_id=blocked.id))
        db.add(PlatformSettings(key="general", value={"interactive_preparation": True, "preparation_email_reminders": True}))
        await db.commit()
        sender = AsyncMock(return_value=True)
        thursday = datetime(2026, 12, 24, 12, tzinfo=timezone.utc)
        assert await dispatch_reminders(db, thursday, sender) == 1
        assert await dispatch_reminders(db, thursday, sender) == 0
        sender.assert_awaited_once_with("reminder@example.com")
    await engine.dispose()
