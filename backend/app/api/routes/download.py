from fastapi import APIRouter, status
from fastapi.responses import RedirectResponse

router = APIRouter(prefix="/download", tags=["App Downloads"])

# The app is the website installed to the home screen (a web app), so it always
# matches the live site. Old APK links send people to the install page.
INSTALL_PAGE_URL = "https://aspirespath.com/download-app"


@router.get("/android-apk")
async def download_android_apk():
    """Old APK link: send visitors to the page that installs the web app."""
    return RedirectResponse(url=INSTALL_PAGE_URL, status_code=status.HTTP_302_FOUND)


@router.get("/app-info")
async def get_app_info():
    """Describes the installable web app."""
    return {
        "name": "AspirePath",
        "type": "web-app",
        "platforms": ["Android", "iPhone", "Windows", "Mac"],
        "install_url": INSTALL_PAGE_URL,
        "size": "Under 1 MB",
        "updates": "Automatic, same as the website",
    }
