"""An unexpected server error must reach the page as JSON with a code, not plain text."""
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app


@pytest.mark.asyncio
async def test_unexpected_error_returns_json_detail_with_code():
    async def boom():
        raise RuntimeError("database fell over")

    app.add_api_route("/api/__boom_test", boom, methods=["POST"])
    try:
        async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as c:
            res = await c.post("/api/__boom_test")
    finally:
        app.router.routes = [r for r in app.router.routes if getattr(r, "path", "") != "/api/__boom_test"]
    assert res.status_code == 500
    detail = res.json()["detail"]
    assert detail.startswith("Something failed on our side.")
    assert "Code: " in detail and "database" not in detail
