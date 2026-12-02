# QA Checklist

Run before every push. Copy the list into the batch entry in `CHANGELOG.md` and tick it.

## Automated

- [ ] `cd frontend && npm test` passes
- [ ] `cd frontend && npm run build` passes with no new warnings

## Safety for live users

- [ ] No changes under `backend/` (unless the batch says so)
- [ ] No changes to `frontend/src/services/` request code (`git diff main -- frontend/src/services` is empty)
- [ ] Every save, upload, delete and apply action on changed pages still calls the same service function as before
- [ ] No new third-party scripts, analytics or external requests
- [ ] No colour, font or logo changes (`git diff main -- frontend/tailwind.config.js frontend/public/logo*` is empty)
- [ ] All existing URLs still open: `/`, `/about`, `/projects`, `/jobs`, `/templates`, `/contact`, `/features/*`, `/college-survival-kit`, `/login`, `/register`, `/dashboard`, `/career-discovery`, `/skill-intelligence`, `/ats-analyzer`, `/placement-preparation`, `/applications`, `/saved`, `/profile`, `/my-projects`, `/projects/submit`, `/admin/dashboard`
- [ ] Logged-in pages tested against a local backend or a test account, never by changing real student data

## Each changed page

- [ ] Desktop (1280 px) looks right
- [ ] Mobile (375 px) looks right, nothing cut off, no sideways scroll
- [ ] Loading state shows skeletons, not "0 results"
- [ ] Empty state has one line and one button
- [ ] Tab through the page: every link and button is reachable with a visible focus ring
- [ ] Copy follows `ux-rules.md`: no banned words, no em or en dashes, no switched-off features
- [ ] Word count recorded in `CHANGELOG.md`
