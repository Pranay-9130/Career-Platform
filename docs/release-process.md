# Release process

## Today

There is no staging environment yet. Every push to `main` goes to production (Vercel and Render).
Pull requests get a Vercel preview, but that preview still talks to the production API.

## Steps for every change

1. Work on a branch.
2. Run the checks:
   - Backend: `cd backend && python -m pytest tests -q` and `python scripts/validate_migrations.py`.
   - Frontend: `cd frontend && npm test && npm run build`.
3. New migrations: create tables or nullable columns only, written so they can run twice
   (check the table or column first). Drops and NOT NULL changes go in a later release. See
   [rollback.md](rollback.md).
4. Open a pull request. Look at the Vercel preview for UI changes.
5. Merge to `main`. Vercel and Render deploy on their own; Render runs `alembic upgrade head` before the
   new version takes traffic.
6. Smoke test production (list below). If anything fails, follow [rollback.md](rollback.md).

## Smoke test

- Home page loads. Log in and log out. Register a new account (use an address you own).
- Dashboard, Skill Intelligence and My projects open without errors.
- Submit a project; as admin, approve it; it shows on Browse projects.
- Resume builder: open a resume, download PDF and DOCX.
- ATS analyzer: run one check.
- Jobs: open a job, apply.
- `GET /api/health/ready` returns ok.

## Staging (needs the client's OK and budget)

- Render: a second service, for example `aspirepath-staging`, with its own PostgreSQL. Never point it at
  the production database. Own env vars: test Gemini key, Google client ID with the staging origin, payment
  test keys later.
- Vercel: a `staging` branch with a fixed preview domain whose `/api` points at the staging service.
- Flow with staging: branch, merge to `staging`, smoke test there (migrations run there first), then merge
  `staging` to `main`.

## Shipping work that is waiting locally

- Nothing is pushed without the owner's OK.
- Before shipping: rebase on the latest `main`, run all checks again, and check every commit's author and
  committer and that no commit has attribution lines.
- Ship either as scheduled drip patches after the current queue ends, or as one pull request for review.
