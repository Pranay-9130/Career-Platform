import hmac
import time
from typing import Dict, List, Optional
from fastapi import Request, HTTPException, status

from app.core.config import settings


def client_ip(request: Request) -> str:
    """
    Resolve the caller's IP without trusting client-supplied forwarding headers.

    Each trusted proxy appends the address it saw to X-Forwarded-For, so the
    real client is the entry TRUSTED_PROXY_COUNT positions from the right.
    Anything further left was sent by the client and can be forged.
    """
    peer = request.client.host if request.client else "127.0.0.1"
    forwarded = request.headers.get("X-Forwarded-For")
    proxies = max(0, int(settings.TRUSTED_PROXY_COUNT or 0))
    if not forwarded or proxies == 0:
        return peer
    hops = [h.strip() for h in forwarded.split(",") if h.strip()]
    if not hops:
        return peer
    # With EDGE_PROXY_SECRET set, only requests that came through the Vercel proxy
    # (which sends the secret) get the full proxy chain. A direct call to the API
    # host is keyed on the last hop, the address the host itself saw.
    secret = (settings.EDGE_PROXY_SECRET or "").strip()
    if secret:
        sent = request.headers.get("x-aspirepath-proxy", "")
        if not hmac.compare_digest(sent.encode(), secret.encode()):
            return hops[-1]
    return hops[-min(proxies, len(hops))]


class SlidingWindowRateLimiter:
    """
    In-memory sliding-window rate limiter protecting API routes from brute-force
    attacks, credential stuffing, inquiry spamming, and AI quota exhaustion.
    """

    # Hard cap on tracked keys so forged identifiers cannot exhaust memory.
    MAX_TRACKED_KEYS = 20000

    def __init__(self, max_requests: int, window_seconds: int, name: str = "RateLimiter"):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.name = name
        # Mapping: client_identifier -> list of timestamps
        self._history: Dict[str, List[float]] = {}

    def _get_client_id(self, request: Request) -> str:
        return f"{self.name}:{client_ip(request)}"

    def _prune(self, now: float) -> None:
        window_start = now - self.window_seconds
        stale = [k for k, ts in self._history.items() if not ts or ts[-1] <= window_start]
        for key in stale:
            self._history.pop(key, None)
        # Still too many live keys: drop the oldest ones.
        overflow = len(self._history) - self.MAX_TRACKED_KEYS
        if overflow > 0:
            oldest = sorted(self._history, key=lambda k: self._history[k][-1])[:overflow]
            for key in oldest:
                self._history.pop(key, None)

    def check(self, client_id: str) -> None:
        now = time.time()
        window_start = now - self.window_seconds

        if len(self._history) >= self.MAX_TRACKED_KEYS:
            self._prune(now)

        timestamps = self._history.get(client_id, [])
        # Prune older than sliding window
        valid_timestamps = [t for t in timestamps if t > window_start]

        if len(valid_timestamps) >= self.max_requests:
            retry_after = int(self.window_seconds - (now - valid_timestamps[0])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many requests to {self.name}. Please try again in {retry_after} seconds.",
                headers={"Retry-After": str(max(1, retry_after))},
            )

        valid_timestamps.append(now)
        self._history[client_id] = valid_timestamps

    def check_key(self, key: Optional[str]) -> None:
        """Rate-limit on an arbitrary identifier, such as a normalized account email."""
        if key:
            self.check(f"{self.name}:{key}")

    def peek_key(self, key: Optional[str]) -> None:
        """Raise 429 if the key is over its limit, without counting this call."""
        if not key:
            return
        client_id = f"{self.name}:{key}"
        now = time.time()
        window_start = now - self.window_seconds
        valid = [t for t in self._history.get(client_id, []) if t > window_start]
        if len(valid) >= self.max_requests:
            retry_after = int(self.window_seconds - (now - valid[0])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many attempts. Please try again in {max(1, retry_after)} seconds.",
                headers={"Retry-After": str(max(1, retry_after))},
            )

    def record_key(self, key: Optional[str]) -> None:
        """Count one event (for example a failed login) against the key."""
        if not key:
            return
        client_id = f"{self.name}:{key}"
        now = time.time()
        if len(self._history) >= self.MAX_TRACKED_KEYS:
            self._prune(now)
        window_start = now - self.window_seconds
        valid = [t for t in self._history.get(client_id, []) if t > window_start]
        valid.append(now)
        self._history[client_id] = valid

    async def __call__(self, request: Request):
        client_id = self._get_client_id(request)
        self.check(client_id)

    def reset(self):
        """Reset internal history for unit testing isolation."""
        self._history.clear()


# Pre-configured security rate limiters
auth_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="AuthLimiter")
# One request bucket per sensitive endpoint, so a campus behind one NAT signing in does not
# use up the registration or password-reset allowance of everyone else on that address.
login_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="LoginLimiter")
register_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="RegisterLimiter")
google_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="GoogleLimiter")
forgot_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="ForgotLimiter")
otp_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60, name="OtpLimiter")
# Failed logins only: per email+IP stops one attacker; the per-account backstop is higher so a
# single noisy IP cannot lock the real owner out, but rotating IPs still gets stopped.
login_failure_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=300, name="LoginFailures")
account_failure_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=300, name="AccountFailures")
# Per-account limits hold even when an attacker rotates IP addresses.
account_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=300, name="AccountLimiter")
contact_rate_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=60, name="ContactLimiter")
ai_rate_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60, name="AILimiter")
general_rate_limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60, name="GeneralLimiter")
# Anonymous usage counters: enough for real use, too low to inflate the admin numbers quickly.
usage_rate_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60, name="UsageLimiter")

ALL_LIMITERS = [
    auth_rate_limiter, login_rate_limiter, register_rate_limiter, google_rate_limiter,
    forgot_rate_limiter, otp_rate_limiter, login_failure_limiter, account_failure_limiter,
    account_rate_limiter, contact_rate_limiter, ai_rate_limiter, general_rate_limiter,
    usage_rate_limiter,
]


def reset_all_limiters() -> None:
    for limiter in ALL_LIMITERS:
        limiter.reset()
