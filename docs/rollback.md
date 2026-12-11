# Rollback

How to undo a bad release. Read the whole section for the part that broke before acting.

## How a release reaches production

- Frontend: Vercel builds `frontend` on every push to `main`. `/api/*` is rewritten to the Render API.
- Backend: Render builds the root `Dockerfile` on every push to `main` (`render.yaml`, `autoDeploy: true`).
- Database: the container entry point `backend/scripts/start_server.py` checks the Alembic graph and the
  database revision, then runs `alembic upgrade head` before the API starts. If that fails the API does not
  start and Render keeps serving the previous deploy. Set `RUN_MIGRATIONS_ON_STARTUP=false` only when
  migrations run as a separate step.
- The FastAPI startup also runs `create_all`, which adds missing tables (never columns).

## 1. Frontend only

1. Vercel dashboard, project, Deployments.
2. Open the last good production deployment, then "Instant Rollback".
3. Check the home page, login and the dashboard.

Vercel keeps the rollback until the next push to `main`, so pause the drip push (section 5) first.

## 2. Backend code

1. Render dashboard, service `aspirepath`, Events.
2. Pick the last good deploy and choose "Rollback".
3. Check `GET /api/health/ready` and a login.

This is only safe when the database schema still fits the old code. Every migration must be backward
compatible for one release: add tables or nullable columns first, backfill, and drop or tighten in a later
release. With that rule a code rollback never needs a schema rollback.

## 3. Database migration

Only when a migration itself is wrong.

1. Take a backup first (section 4).
2. Render shell on the service: `cd /app && python -m alembic current` to see the revision.
3. `python -m alembic downgrade -1` to step back one revision. Repeat only if needed.
4. Roll back the backend code (section 2) so startup does not upgrade again, or set
   `RUN_MIGRATIONS_ON_STARTUP=false` until the fix is out.
5. Downgrades drop the tables or columns that revision added. Data in them is lost; restore from the
   backup if it matters.

### AspirePath 2.0 tables

The 2.0 migrations only add new tables; no existing table or column changes, so public jobs, logins and
applications keep working after a downgrade. In order, newest last:

| Revision | Adds |
|---|---|
| d1e2f3a40024 | institutions, domains, student and staff links |
| e2f3a4b50025 | link change requests, link history, recovery emails |
| f3a4b5c60026 | placement profiles, academic change requests |
| a4b5c6d70027 | campus drives, eligibility rules, results, placement applications |
| b5c6d7e80028 | campus notices (one notice per event) |

To turn campus placements off without losing data, roll back the backend code only and leave the tables.
Downgrade a 2.0 revision only when that migration itself is broken, and back up first: it drops the
student and staff data in those tables.

## 4. Backups

- The database is managed PostgreSQL. Confirm with the client which provider and plan it is, who has
  access, and whether point-in-time restore is on. Write the answer here.
- Before any manual migration step: make a manual backup or snapshot in the provider dashboard.
- Restore goes to a new database first; point `DATABASE_URL` at it only after checking it.

## 5. Pause the drip push

The scheduled push runs from the Windows task "AspirePath drip push" (11:00, 16:00, 21:00 IST).

- Pause: Task Scheduler, right-click the task, Disable.
- Resume: Enable. Patches that were due while paused go out on the next run, at most 3 per run.
- Nothing in `push-queue/schedule.json` needs to change to pause.

## After any rollback

- Write down what broke, what was rolled back and when.
- Fix on a branch, run the backend and frontend tests and the build, then release again.
