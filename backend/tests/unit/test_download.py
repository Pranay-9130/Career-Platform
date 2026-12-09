import hashlib

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.api.routes import download
from app.main import app


@pytest_asyncio.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture(autouse=True)
def clear_hash_cache():
    download._APK_HASH_CACHE.clear()
    yield
    download._APK_HASH_CACHE.clear()


@pytest.mark.asyncio
async def test_apk_redirects_to_release_when_not_on_disk(client, monkeypatch):
    monkeypatch.setattr(download, "resolve_apk_path", lambda: None)
    resp = await client.get("/api/download/android-apk", follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["location"] == download.RELEASE_APK_URL


@pytest.mark.asyncio
async def test_apk_is_streamed_when_present_locally(client, monkeypatch, tmp_path):
    apk = tmp_path / "AspirePath.apk"
    apk.write_bytes(b"PK\x03\x04local-build")
    monkeypatch.setattr(download, "resolve_apk_path", lambda: apk)
    resp = await client.get("/api/download/android-apk")
    assert resp.status_code == 200
    assert resp.content == b"PK\x03\x04local-build"
    assert resp.headers["content-type"] == "application/vnd.android.package-archive"
    assert 'filename="AspirePath.apk"' in resp.headers["content-disposition"]


@pytest.mark.asyncio
async def test_app_info_uses_release_metadata_without_local_apk(client, monkeypatch):
    monkeypatch.setattr(download, "resolve_apk_path", lambda: None)
    resp = await client.get("/api/download/app-info")
    assert resp.status_code == 200
    body = resp.json()
    assert body["sha256"] == download.OFFICIAL_APK_SHA256
    assert body["file_size"] == f"{download.OFFICIAL_APK_SIZE_BYTES / (1024 * 1024):.1f} MB"
    assert body["download_url"] == "/api/download/android-apk"
    assert body["cloud_cdn_url"] == download.RELEASE_APK_URL


@pytest.mark.asyncio
async def test_app_info_hashes_a_local_apk(client, monkeypatch, tmp_path):
    apk = tmp_path / "AspirePath.apk"
    apk.write_bytes(b"x" * 2048)
    monkeypatch.setattr(download, "resolve_apk_path", lambda: apk)
    resp = await client.get("/api/download/app-info")
    assert resp.json()["sha256"] == hashlib.sha256(b"x" * 2048).hexdigest()


def test_file_hash_is_cached_until_the_file_changes(tmp_path):
    apk = tmp_path / "AspirePath.apk"
    apk.write_bytes(b"first")
    first = download._sha256_file(apk)
    assert first == hashlib.sha256(b"first").hexdigest()
    assert len(download._APK_HASH_CACHE) == 1

    apk.write_bytes(b"second build")
    assert download._sha256_file(apk) == hashlib.sha256(b"second build").hexdigest()
    assert len(download._APK_HASH_CACHE) == 1


def test_resolve_ignores_small_placeholder_files(monkeypatch, tmp_path):
    folder = tmp_path / "downloads"
    folder.mkdir()
    (folder / "AspirePath.apk").write_bytes(b"placeholder")
    monkeypatch.chdir(tmp_path)
    found = download.resolve_apk_path()
    assert found is None or found.stat().st_size > 10 * 1024 * 1024
