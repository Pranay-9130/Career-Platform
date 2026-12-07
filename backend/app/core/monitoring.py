"""In-process request counters and recent failures for the admin monitoring page.

Kept in memory per server process: numbers reset when the server restarts.
"""
import threading
from collections import deque
from datetime import datetime, timezone
from typing import Deque, Dict, List

SLOW_REQUEST_MS = 500
_KEEP = 50


class RequestMonitor:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.reset()

    def reset(self) -> None:
        with self._lock:
            self.started_at = datetime.now(timezone.utc)
            self.requests = 0
            self.client_errors = 0
            self.server_errors = 0
            self.recent_errors: Deque[Dict] = deque(maxlen=_KEEP)
            self.recent_slow: Deque[Dict] = deque(maxlen=_KEEP)

    def record(self, method: str, route: str, status_code: int, duration_ms: float) -> None:
        entry = {
            "at": datetime.now(timezone.utc).isoformat(),
            "method": method,
            "route": route[:200],
            "status": status_code,
            "duration_ms": round(duration_ms, 1),
        }
        with self._lock:
            self.requests += 1
            if status_code >= 500:
                self.server_errors += 1
                self.recent_errors.appendleft(entry)
            elif status_code >= 400:
                self.client_errors += 1
            if duration_ms > SLOW_REQUEST_MS:
                self.recent_slow.appendleft(entry)

    def snapshot(self) -> Dict:
        with self._lock:
            return {
                "started_at": self.started_at,
                "requests": self.requests,
                "client_errors": self.client_errors,
                "server_errors": self.server_errors,
                "recent_errors": list(self.recent_errors),
                "recent_slow": list(self.recent_slow),
            }


monitor = RequestMonitor()


def route_template(scope: Dict, fallback: str) -> str:
    """The matched route pattern (no ids or slugs), else the raw path."""
    route = scope.get("route")
    path = getattr(route, "path", None)
    if not path:
        return fallback
    return path if path.startswith("/api") else "/api" + path
