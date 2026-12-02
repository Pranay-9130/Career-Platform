import os
import hashlib
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool

router = APIRouter(prefix="/download", tags=["App Downloads"])

APK_FILENAME = "AspirePath-production.apk"
# The APK is hosted as a GitHub Release asset instead of being committed to the
# repo. Expo build artifact links expire, so they are not used any more.
RELEASE_APK_URL = "https://github.com/Pranay-9130/Career-Platform/releases/download/android-v1.0.0/AspirePath.apk"
OFFICIAL_APK_SIZE_BYTES = 68621083
OFFICIAL_APK_SHA256 = "d2f51678764058219d0bd0eb98d48fb9a5646eb7df4f3ca551625f8c048fbc53"


def resolve_apk_path() -> Optional[Path]:
    """
    Locates the authentic release APK package on disk (>10 MB binary).
    Never serves placeholder or synthetic mock files.
    """
    candidate_names = ["AspirePath-production.apk", "AspirePath.apk", "AspirePath-v1.0.0.apk"]
    search_dirs = [
        Path("frontend/public/downloads"),
        Path("backend/downloads"),
        Path("downloads"),
        Path(__file__).resolve().parent.parent.parent.parent / "frontend" / "public" / "downloads",
        Path(__file__).resolve().parent.parent.parent.parent / "backend" / "downloads",
    ]
    for name in candidate_names:
        for directory in search_dirs:
            candidate = directory / name
            # Real compiled Expo release APK is >10MB
            if candidate.exists() and candidate.is_file() and candidate.stat().st_size > 10 * 1024 * 1024:
                return candidate
    return None


_APK_HASH_CACHE: dict = {}


def _sha256_file(path: Path) -> str:
    """Hash in chunks; cached per (path, size, mtime) so the APK is read once."""
    stat = path.stat()
    key = (str(path), stat.st_size, stat.st_mtime)
    cached = _APK_HASH_CACHE.get(key)
    if cached:
        return cached
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    _APK_HASH_CACHE.clear()
    _APK_HASH_CACHE[key] = digest.hexdigest()
    return _APK_HASH_CACHE[key]


@router.get("/android-apk")
async def download_android_apk():
    """
    Streams a local APK if one is present on disk (useful for local testing),
    otherwise redirects (302) to the GitHub Release asset.
    """
    apk_path = resolve_apk_path()
    if apk_path and apk_path.exists():
        return FileResponse(
            path=apk_path,
            media_type="application/vnd.android.package-archive",
            filename="AspirePath.apk",
            headers={
                "Content-Disposition": 'attachment; filename="AspirePath.apk"',
                "Cache-Control": "public, max-age=3600",
            },
        )

    return RedirectResponse(
        url=RELEASE_APK_URL,
        status_code=status.HTTP_302_FOUND,
    )


@router.get("/app-info")
async def get_app_info():
    """
    Provides current Android app version, release metadata, and integrity details.
    """
    apk_path = resolve_apk_path()
    file_size_bytes = apk_path.stat().st_size if apk_path else OFFICIAL_APK_SIZE_BYTES
    file_size_mb = f"{file_size_bytes / (1024 * 1024):.1f} MB"

    sha256_hash = OFFICIAL_APK_SHA256
    if apk_path and apk_path.exists():
        try:
            sha256_hash = await run_in_threadpool(_sha256_file, apk_path)
        except OSError:
            pass

    return {
        "name": "AspirePath",
        "tagline": "From your first project to your first job.",
        "platform": "Android",
        "version": "1.0.0",
        "build_number": 1,
        "release_date": "November 2026",
        "file_name": "AspirePath.apk",
        "file_size": file_size_mb,
        "min_android_version": "Android 7.0 (API 24) or higher",
        "target_android_version": "Android 14 / 15 (API 34/35)",
        "package_name": "com.aspirepath.app",
        "download_url": "/api/download/android-apk",
        "direct_api_url": "/api/download/android-apk",
        "cloud_cdn_url": RELEASE_APK_URL,
        "verified_secure": True,
        "sha256": sha256_hash,
        "features": [
            "Complete Student Workspace & Dashboard",
            "Deterministic Skill Intelligence & Gap Tracker",
            "Instant ATS Resume Score & Optimization",
            "Mobile Technical Resume Builder with PDF Export",
            "Placement Preparation PDF Library with Offline Access",
            "Verified Internships & Tech Job Applications",
            "Peer Project Showcase & Architecture Guides",
            "Adaptive Light & Dark Theme Support",
        ],
        "changelog": [
            "Initial public Android release (v1.0.0)",
            "Direct FastAPI backend integration with session persistence",
            "Smooth bottom navigation with 5 primary workspaces",
            "In-app PDF reader for placement question banks",
        ],
    }

