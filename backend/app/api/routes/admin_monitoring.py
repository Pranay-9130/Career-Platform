"""Admin monitoring: server uptime, database check, migration version, recent failures."""
import time
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import require_role
from app.core.config import settings
from app.core.database import get_db
from app.core.monitoring import monitor
from app.models.user import UserRole

# Keep in step with scripts/validate_migrations.py.
EXPECTED_MIGRATION = "e2f3a4b50025"


class RequestEntry(BaseModel):
    at: str
    method: str
    route: str
    status: int
    duration_ms: float


class DatabaseStatus(BaseModel):
    ok: bool
    latency_ms: Optional[float] = None
    migration: Optional[str] = None
    migration_current: bool = False


class MonitoringReport(BaseModel):
    environment: str
    started_at: datetime
    uptime_seconds: int
    requests: int
    client_errors: int
    server_errors: int
    database: DatabaseStatus
    recent_errors: List[RequestEntry]
    recent_slow: List[RequestEntry]


router = APIRouter(
    prefix="/admin/monitoring",
    tags=["Admin monitoring"],
    dependencies=[Depends(require_role(UserRole.ADMIN))],
)


async def _database_status(db: AsyncSession) -> DatabaseStatus:
    start = time.perf_counter()
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        return DatabaseStatus(ok=False)
    latency = round((time.perf_counter() - start) * 1000, 1)
    try:
        version = (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar()
    except Exception:
        await db.rollback()
        version = None
    return DatabaseStatus(ok=True, latency_ms=latency, migration=version, migration_current=version == EXPECTED_MIGRATION)


@router.get("", response_model=MonitoringReport)
async def get_monitoring(db: AsyncSession = Depends(get_db)):
    snap = monitor.snapshot()
    uptime = int((datetime.now(timezone.utc) - snap["started_at"]).total_seconds())
    return MonitoringReport(
        environment=settings.ENVIRONMENT,
        uptime_seconds=uptime,
        database=await _database_status(db),
        **snap,
    )
