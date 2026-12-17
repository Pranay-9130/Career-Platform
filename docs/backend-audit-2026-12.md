# Backend Audit, December 2026

Scope: `backend/` (FastAPI app, config, auth, routes, services, deploy files) on `main` at `b4a89c6`.
Every environment key in `backend/.env.example` was traced to the code that reads it.

Fixes are on branch `backend-audit`. Items under "Needs a decision" are not changed in code.

## Summary

| Severity | Found | Fixed in this branch | Needs a decision or manual step |
|---|---|---|---|
| High | 5 | 5 | 0 |
| Medium | 8 | 8 | 0 |
| Low / config | 5 | 5 | 0 |
| Open items | 9 | 0 | 9 |

## High

### H1. Stored XSS through project links
`github_url`, `live_demo_url` and `video_demo_url` accepted any string. The frontend renders them as `href` (`ProjectDetailPage.jsx`, `AdminDashboardPage.jsx`), and React 18 still runs `javascript:` URLs. A student could submit a project whose demo link runs script in the browser of any visitor, including the admin reviewing it.

Fix: `app/schemas/project.py` accepts only `http(s)` links on create and update (422 otherwise). On read, unsafe values already in the database are dropped instead of returned.

### H2. Gemini API key written to logs, and AI calls always failing
The key was sent in the URL query string (`?key=...`). The default model `gemini-1.5-pro` has been retired by Google, so every call failed, and the logged `httpx` error contains the full URL, key included. AI features silently used the rule-based fallback every time.

Fix: key moved to the `x-goog-api-key` header in `ats_analyzer.py` and `skill_intelligence.py`. Default model is now `gemini-2.5-flash`.

Action: rotate `GEMINI_API_KEY` in Google AI Studio and Render, since past logs may contain it. Set `GEMINI_MODEL=gemini-2.5-flash` on Render if it is set there.

### H3. Login rate limit bypass with a forged X-Forwarded-For
The limiter keyed on the first `X-Forwarded-For` entry, which the client controls. Changing it per request gave unlimited password guesses. The history dict also grew without bound.

Fix: `app/core/rate_limiter.py` takes the entry added by the trusted proxies (`TRUSTED_PROXY_COUNT`, default 2 for Vercel rewrite then Render), caps tracked keys, and adds a per-account limiter (10 attempts per 5 minutes per email) on login, forgot-password and OTP verification. The per-account limit holds even if someone calls Render directly and forges headers.

### H4. Public template endpoint served private project archives
`GET /api/resumes/templates/file/{key}` and `/api/admin/templates/file/{key}` returned any row from `stored_archives` by key, with `Access-Control-Allow-Origin: *`. That table also holds project source ZIPs (including unpublished ones) and `system/templates_catalog.json`.

Fix: both endpoints only serve `templates/...` keys and legacy flat keys. Project archives stay behind `/api/projects/{slug}/download`, which checks publish status and ownership.

### H5. Project could reference another user's archive
`zip_storage_key` on project create and update was stored without checking who uploaded the archive.

Fix: `projects.py` verifies the archive belongs to the caller (admins exempt) before saving it.

## Medium

| ID | Problem | Fix |
|---|---|---|
| M1 | Login time showed whether an email exists (bcrypt only ran for real users). `X-Login-Breakdown` and `Server-Timing` headers exposed per-step timing in production. | Unknown emails now run a dummy bcrypt check. Timing headers only outside production. |
| M2 | User text (names, project titles, reviewer notes) went into email HTML unescaped, and titles could put line breaks into the subject. | All user text escaped with `html.escape`; subject whitespace collapsed. |
| M3 | Project owners could set `reviewer_notes`, faking moderator feedback. | Ignored for non-admins. |
| M4 | Resume extract, skill PDF and admin PDF uploads read the whole body before checking size, risking memory exhaustion on the 512 MB instance. PDF parsing ran on the event loop and blocked every other request. | Reads capped at limit + 1 byte; parsing moved to a thread pool. |
| M5 | Public profile lookup (no login) accepted a full email (account enumeration), treated `%` and `_` as wildcards, returned HTTP 500 when two accounts share an email prefix, and loaded every active user on each name lookup. | Full emails rejected, wildcards escaped, ambiguous prefixes return 404, name lookup narrowed in SQL. |
| M6 | `/api/download/app-info` read and hashed a 65 MB APK on every request, on the event loop. | Hash streamed in chunks, cached, computed in a thread pool. |
| M7 | `DEBUG` defaulted to `True`. If unset in production, `/docs` was public and SQL echo logged queries with parameters. | `DEBUG` now defaults to `False` when `ENVIRONMENT` is production. |
| M8 | The contact form only logged messages; nobody received them. | Forwarded to new `CONTACT_EMAIL` when set; a warning is logged when it is not. |

## Low / config

| ID | Problem | Fix |
|---|---|---|
| L1 | `.env.example` recommended `EMAIL_PROVIDER=smtp`, but Render free instances block SMTP ports, so password reset emails could never send. | Example now uses `resend`, with a note on SMTP. |
| L2 | OTP emails said "5 minutes" regardless of `OTP_EXPIRE_MINUTES`. | Text uses the setting. |
| L3 | Example set `ACCESS_TOKEN_EXPIRE_MINUTES=60`; code default is 15. | Example set to 15. |
| L4 | `STORAGE_ENDPOINT_URL` was in the example but not a setting; all `STORAGE_*` keys are unused (only database storage exists). | Setting added, example marked as reserved. |
| L5 | Google sign-in created an unused access token without a session id. | Dead call removed. |

## Every environment key

| Key | Read by | Status |
|---|---|---|
| `ENVIRONMENT` | config, auth cookies, email, lifespan | OK |
| `PORT` | `scripts/start_server.py` (env directly) | OK. Render injects it. |
| `DEBUG` | docs URLs, SQL echo | Fixed (M7) |
| `ALLOWED_ORIGINS` | CORS, session origin check | OK |
| `FRONTEND_URL` | sitemap, email links, CORS | OK |
| `TRUSTED_PROXY_COUNT` | rate limiter | New (H3), default 2 |
| `EDGE_PROXY_SECRET` | rate limiter | New (A5), empty by default. When set, forwarded IPs are trusted only on requests carrying it in `x-aspirepath-proxy` |
| `DATABASE_URL` | engine | OK. Required in production. |
| `SYNC_DATABASE_URL` | Alembic, start script | OK. Derived when unset. |
| `JWT_SECRET` | tokens, legacy OTP | OK. Weak values rejected in production. |
| `JWT_ALGORITHM` | tokens | OK. Keep `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | access tokens | Example aligned (L3) |
| `REFRESH_TOKEN_EXPIRE_DAYS` | refresh cookie, sessions | OK |
| `ADMIN_USERNAME` | admin login alias | OK |
| `ADMIN_EMAIL` | registration block, provision script | OK |
| `GOOGLE_CLIENT_ID` | Google sign-in, `/api/auth/config` | OK. Public identifier. |
| `EMAIL_PROVIDER` | email service | Example fixed (L1) |
| `EMAIL_FROM` | email service | See open item O5 |
| `EMAIL_API_KEY` | Resend, SendGrid | OK |
| `CONTACT_EMAIL` | contact form | New (M8) |
| `SMTP_*` | SMTP only | OK, but blocked on Render free |
| `OTP_EXPIRE_MINUTES` | reset OTP | Fixed (L2) |
| `OTP_MAX_ATTEMPTS` | reset OTP | OK |
| `OTP_RESEND_COOLDOWN_SECONDS` | forgot-password response | OK (returned to client only) |
| `GEMINI_API_KEY` | ATS, skill advice, mentor chat | Fixed (H2). Rotate. |
| `GEMINI_MODEL` | same | Fixed (H2) |
| `STORAGE_*` | nothing | Reserved (L4) |
| `RESEND_API_KEY` | Resend fallback for `EMAIL_API_KEY` | OK, code only |
| `ADMIN_EMAILS` | admin login alias | See O7 |
| `RENDER_EXTERNAL_URL`, `FRONTEND_DIST_DIR` | single-service deploy | OK, set by Render / Dockerfile |
| `WEB_CONCURRENCY`, `RUN_MIGRATIONS_ON_STARTUP` | start script, session cache | See O3 and O8 |

## Needs a decision or manual step

| ID | Item | Recommendation |
|---|---|---|
| O1 | `backend/postgres_export.sql` and `backend/dev.db` are in git history with real accounts and password hashes. | Rotate the admin password (`py scripts/provision_admin.py`), then purge both files from history and force-push. |
| O2 | Owners can edit a Published project and the change goes live without review. | Move non-admin edits of Published projects back to Submitted, or keep edits as a pending revision. Product call. |
| O3 | Render runs with `RUN_MIGRATIONS_ON_STARTUP=false`, and startup calls `create_all` plus a hand-written `ALTER`. Alembic migrations never run in production, so columns added to existing tables by later migrations are missing. | Run `alembic upgrade head` against the direct (non-pooler) database URL as a release step, then drop `create_all` from startup. |
| O4 | About 400 MB of APK files are committed (three 65 MB copies in both `backend/downloads` and `frontend/public/downloads`). Vercel already redirects these paths to the Expo CDN. | Delete them from the repo and serve from the CDN only. Done: no APK in the repo, and since Dec 17 2026 the app is an installable web app, so no APK is published at all. |
| O5 | With `EMAIL_FROM` on an unverified domain, the code falls back to `onboarding@resend.dev`, which Resend only delivers to the account owner. Password reset emails fail for everyone else. | Verify a sending domain in Resend and set `EMAIL_FROM` to it on Render. |
| O6 | Every Gemini key that was used in production may be in logs (H2). | Rotate it. |
| O7 | `ADMIN_EMAILS` hardcodes a personal Gmail address in source. | Move it to an environment variable. |
| O8 | Rate limiter and session cache are in-memory per process. | Correct only while `WEB_CONCURRENCY=1`. Use Redis before scaling out. |
| O9 | Placement material preview and download do not check `is_published` (IDs are random UUIDs). | Add the check if unpublished drafts must stay private. |

## Verification

Backend suite on Python 3.13 with SQLite: **277 passed, 0 failed** (`pytest tests --ignore=tests/benchmark_concurrency.py`).

- `tests/unit/test_backend_audit_fixes.py` (new) covers H1, H3, H4, H5, M1, M2, M3, M5 and M7.
- `test_create_project_requires_github_or_zip_when_submitted` now stores an archive owned by the student, since unknown archive keys are rejected (H5).
- `test_shared_admin_alias_verifies_candidates_concurrently` asserts wall-clock time under 0.32 s and fails when the machine is busy. It passes when run on an idle machine; it is timing-sensitive, not broken.

Not tested here: real Gemini, Resend and PostgreSQL calls. Check AI features and a password reset email on staging after deploy.
