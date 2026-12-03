import os
import sys

# Ensure tests run strictly in test mode with SQLite and console email simulation
os.environ["ENVIRONMENT"] = "test"
os.environ["EMAIL_PROVIDER"] = "console"
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"

import pytest
from app.core.rate_limiter import (
    auth_rate_limiter,
    account_rate_limiter,
    contact_rate_limiter,
    ai_rate_limiter,
    general_rate_limiter,
    reset_all_limiters,
)
from app.core.config import settings

@pytest.fixture(autouse=True)
def isolate_test_runtime():
    """
    Ensure rate limiters start with an empty sliding window for each unit test,
    preventing cross-test pollution while keeping rate limiting fully enabled.
    """
    auth_rate_limiter.reset()
    account_rate_limiter.reset()
    contact_rate_limiter.reset()
    ai_rate_limiter.reset()
    general_rate_limiter.reset()
    reset_all_limiters()
    previous_environment = settings.ENVIRONMENT
    previous_email_provider = settings.EMAIL_PROVIDER
    settings.ENVIRONMENT = "test"
    settings.EMAIL_PROVIDER = "console"
    yield
    settings.ENVIRONMENT = previous_environment
    settings.EMAIL_PROVIDER = previous_email_provider
    reset_all_limiters()
    auth_rate_limiter.reset()
    account_rate_limiter.reset()
    contact_rate_limiter.reset()
    ai_rate_limiter.reset()
    general_rate_limiter.reset()
