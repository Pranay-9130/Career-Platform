# Performance before and after the revamp

Measured 7 Dec 2026 on one Windows laptop.

- Before: `b4a89c6` (29 Nov, the last commit before the revamp `d53b1c6`).
- After: `2099e60` (current `main`).

## Frontend bundle

`vite build` at each commit with the same installed packages. Gzip at level 9.

| | Before | After | Change |
|---|---|---|---|
| JS and CSS loaded on first visit (`index.html`) | 529 KB (138 KB gzip) | 449 KB (131 KB gzip) | 15% smaller (5% gzip) |
| CSS | 117 KB (17.1 KB gzip) | 90 KB (14.4 KB gzip) | 23% smaller |
| All JS, every page | 2.82 MB (752 KB gzip), 60 files | 2.70 MB (743 KB gzip), 68 files | 4% smaller |

The first visit downloads less because more pages are split into their own files and load only when
opened. The PDF viewer (325 KB) was already split out before and is unchanged.

## API

`backend/tests/benchmark_concurrency.py`, run in-process (no network) against a SQLite file with the same
data at both commits: 1 student, 60 published projects, 60 jobs. Endpoints: jobs list, job filters,
projects list, resume templates, health. 8 seconds per step after a 2 second ramp-up. Each commit was run
twice, in opposite order.

| Users | Before p95 (ms), runs 1 and 2 | After p95 (ms), runs 1 and 2 |
|---|---|---|
| 10 | 134, 111 | 171, 126 |
| 25 | 252, 565 | 298, 567 |
| 50 | 599, 775 | 693, 668 |

No failures in any run. The two runs of the same commit differ more than the two commits do, so on this
setup the API speed did not change in a way that can be measured. That is expected: the backend changes
since the revamp are about correctness and security (sessions, rate limits, origin checks), not speed. The
database indexes added in `f6a7b8c90014` help PostgreSQL with real data volumes, which a 120-row SQLite
file does not show.

## Not measured

- Lighthouse scores. Needs a Lighthouse run on the deployed site or a preview build; not done here.
- Production. Load tests are never run against production. The earlier files `backend/benchmark-*.csv`
  were taken against production on 12 Nov and mostly show network and Render time, so they are not
  comparable with the numbers above.
- Render cold start (about 50 to 60 seconds after the free service sleeps). It is the biggest delay users
  see and is not affected by code. A paid always-on instance removes it.

## How to repeat

1. `git worktree add <dir> <commit>` for each commit.
2. Seed the same data into a fresh SQLite file at each commit, then run
   `python -u tests/benchmark_concurrency.py --stages 10,25,50 --duration 8 --ramp-up 2` from `backend`
   with `DATABASE_URL` and `SYNC_DATABASE_URL` pointing at that file.
3. `npx vite build` in `frontend` at each commit and compare `dist/assets`; the files listed in
   `dist/index.html` are the first-visit load.
