import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.api.routes import download
from app.main import app


@pytest_asyncio.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.mark.asyncio
async def test_old_apk_link_goes_to_install_page(client):
    resp = await client.get("/api/download/android-apk", follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["location"] == download.INSTALL_PAGE_URL
    assert "github.com" not in resp.headers["location"]


@pytest.mark.asyncio
async def test_app_info_describes_web_app(client):
    resp = await client.get("/api/download/app-info")
    assert resp.status_code == 200
    body = resp.json()
    assert body["type"] == "web-app"
    assert body["install_url"] == download.INSTALL_PAGE_URL
    assert "sha256" not in body
