# Release Plan

All work is built on branch `ux/simplify`, one commit per batch. Batches are pushed on the dates below so live users get small, safe changes and the client can review each one.

| Push | Date | Batch | What students notice |
|---|---|---|---|
| 1 | Wed 2 Dec | A: Foundation + security | Nothing visible. Removes the database export from the repo; adds shared layout pieces and these docs |
| 2 | Sat 5 Dec | B: Public pages | New simpler navbar, footer, Home, About and feature explainer pages |
| 3 | Wed 9 Dec | C: Student area | New sidebar groups and a 5-part dashboard with a clear "next step" |
| 4 | Sat 12 Dec | D: Tool pages | Simpler Skill check, Resume check, Career quiz and Interview prep pages |
| 5 | Tue 15 Dec | E: Lists, auth, polish | Simpler Projects, Jobs and Templates; clearer login errors; mobile fixes |
| Final | Fri 18 Dec | Fixes + sign-off | Fixes from client review; final QA; handover |

## How to push a batch

1. Run the checks in `qa-checklist.md` on the batch commit.
2. Push the branch and open (or update) the PR to `main`. Vercel posts a preview URL.
3. Client reviews the preview and approves.
4. Merge. Vercel deploys to production.
5. Fill in the date and preview link for that batch in `CHANGELOG.md`.

## Client actions outside this branch

| Action | Who | When |
|---|---|---|
| Change the admin account password (it was in the public repo export) | Client | As soon as possible, before Push 1 |
| Decide whether to purge `backend/postgres_export.sql` from git history (needs a force-push) | Client | Before Push 1 |
| Give the developer collaborator access to the repo | Client | Before Push 1 |
