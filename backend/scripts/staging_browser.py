"""Browser smoke test on the isolated PostgreSQL-backed staging deployment."""
import json
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = "http://127.0.0.1:5191"
PASSWORD = "Staging-synthetic-only-2026!"
fixture = json.loads(Path(os.environ["ASPIRE_STAGING_FIXTURE"]).read_text(encoding="utf-8"))


def login(page, name):
    page.goto(URL + "/login", wait_until="domcontentloaded")
    page.locator("#login-email").fill(fixture["emails"][name])
    page.locator("#login-password").fill(PASSWORD)
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_url(lambda url: "/login" not in url, timeout=30000)


with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    errors = []
    context = browser.new_context(viewport={"width": 390, "height": 844}, permissions=["microphone"])
    student = context.new_page()
    student.on("pageerror", lambda error: errors.append(str(error)))
    login(student, "student")
    student.goto(URL + "/placement-preparation")
    expect(student.get_by_text("My preparation plan", exact=True)).to_be_visible(timeout=30000)
    expect(student.get_by_role("heading", name="Coding practice", exact=True)).to_be_visible(timeout=30000)
    student.get_by_label("Solution").fill("print(sum(map(int,input().split())))")
    student.get_by_role("button", name="Run tests", exact=True).click()
    expect(student.get_by_text("4 of 4 tests passed", exact=True)).to_be_visible(timeout=70000)
    student.locator("select").filter(has_text="HR interview").select_option("hr")
    student.get_by_role("button", name="Start interview", exact=True).click()
    voice = student.get_by_text("Optional voice response", exact=True).first
    expect(voice).to_be_visible(timeout=20000)
    student.get_by_role("button", name="Start recording", exact=True).first.click()
    expect(student.get_by_text("Recording…", exact=True)).to_be_visible(timeout=10000)
    student.wait_for_timeout(1200)
    student.get_by_role("button", name="Stop", exact=True).first.click()
    expect(student.locator("audio").first).to_be_visible(timeout=10000)
    assert student.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Mobile layout overflow"
    student.goto(URL + "/career-discovery")
    expect(student.get_by_text("Your career overview", exact=True)).to_be_visible(timeout=20000)
    assert student.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Mobile career layout overflow"
    student.goto(URL + "/campus-placements")
    expect(student.get_by_role("heading", name="Opportunities", exact=True)).to_be_visible(timeout=30000)
    student.get_by_role("group", name="Filter campus opportunities").get_by_role("button", name="Applications").click()
    expect(student.get_by_role("heading", name="Synthetic graduate internship")).to_be_visible()
    expect(student.get_by_role("heading", name="College announcements")).to_be_visible()
    assert student.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Mobile campus layout overflow"
    student.goto(URL + f"/resume-builder/{fixture['resume_id']}")
    student.get_by_role("button", name="Use in Placement Profile").click()
    expect(student.get_by_role("heading", name="Review suggested details")).to_be_visible(timeout=30000)
    expect(student.get_by_label("Projects", exact=True)).to_have_value("Saved resume browser project")
    student.get_by_role("button", name="Confirm and add to profile").click()
    expect(student.get_by_text("Resume details saved.", exact=False)).to_be_visible(timeout=20000)
    assert student.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Mobile profile layout overflow"

    admin = browser.new_context(viewport={"width": 1280, "height": 800}).new_page()
    admin.on("pageerror", lambda error: errors.append(str(error)))
    login(admin, "admin")
    admin.goto(URL + "/admin/placement-preparation")
    expect(admin.get_by_text("Interactive preparation content", exact=True)).to_be_visible(timeout=20000)
    admin.goto(URL + "/admin/settings")
    expect(admin.get_by_label("Isolated coding practice (runner required)")).to_be_checked(timeout=20000)
    expect(admin.get_by_label("Optional voice interview practice")).to_be_checked()
    assert not errors, errors
    print("Staging browser verified campus opportunities, resume import, coding grading, local voice recording/playback, career overview and admin flags.")
    browser.close()
