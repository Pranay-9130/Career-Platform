# AspirePath UX Revamp

Started 1 December 2026. Final delivery 18 December 2026.

## Status

| Batch | What | Commit on `ux/simplify` | Push date |
|---|---|---|---|
| A | Foundation, security cleanup, these docs | `Add UX revamp foundation and remove DB export` | Wed 2 Dec |
| B | Navbar, footer, Home, About, feature pages | `Simplify navbar, footer, home, about and feature pages` | Sat 5 Dec |
| C | Student sidebar and dashboard | `Simplify student dashboard and sidebar` | Wed 9 Dec |
| D | Skill Intelligence, ATS, Career Discovery, Placement Preparation | `Simplify Skill Intelligence, ATS, Career Discovery and prep pages` | Sat 12 Dec |
| E | Projects, Jobs, Templates, login and register | `Simplify projects, jobs, templates and auth pages` | Tue 15 Dec |

All five batches are built and committed. They go live one at a time on the dates in [release-plan.md](release-plan.md).

## Goal

Make AspirePath simple. A student should understand the site in 10 seconds and always know the next thing to click.

About 100 students use the live site, so every change has to be safe for them:

- Same URLs (old links and bookmarks keep working)
- Same data and API (no backend or database changes)
- No downtime (each batch goes out as a separate push and preview)

## Data safety (hard rule)

Student data must never be lost, changed or sent anywhere new.

- No backend, database, migration or API changes in this work.
- Every existing API call, save and upload in the frontend keeps working exactly as before. Layout changes move UI around; they do not remove the code that loads or saves data.
- No new third-party scripts, analytics or trackers.
- No testing with real student accounts. Logged-in pages are tested against a local backend with test data.
- Removing `backend/postgres_export.sql` from the repo does not touch the live database on Neon. It only removes a public copy. The file is still recoverable from git history (commit `b4a89c6`) if the client wants a private backup.

## Scope

**In scope:** layouts, page structure, navigation, copy, loading and empty states, mobile layout, the student journey.

**Not changing:** colours, theme tokens (`frontend/tailwind.config.js`), fonts, logo, backend, database, admin portal.

**Out of scope (quote separately later):** Resume Builder, paid Project Marketplace, backend speed work (Render paid tier, image storage), admin redesign, Android app.

## How to use these docs

| File | Read it when |
|---|---|
| [ux-rules.md](ux-rules.md) | Before touching any page. Layout, components, copy rules, glossary |
| [feature-audit.md](feature-audit.md) | Deciding whether a feature stays, gets simpler, or gets hidden |
| [screen-plan.md](screen-plan.md) | Checking what changes on each screen and its status |
| [release-plan.md](release-plan.md) | Checking which batch is pushed when |
| [CHANGELOG.md](CHANGELOG.md) | Seeing exactly what changed in each batch |
| [decisions.md](decisions.md) | Understanding why something was done a certain way |
| [qa-checklist.md](qa-checklist.md) | Before every push |

**Rule:** every commit that changes the UI also updates `CHANGELOG.md` and the status in `screen-plan.md`.

## Building blocks added for this work

| Piece | File | What it is for |
|---|---|---|
| Journey data | `frontend/src/constants/journey.js` | The 5 steps and the tool list. Change names or routes here only |
| `PageHeader` | `frontend/src/components/layout/PageHeader.jsx` | Top of every page: title, one line, actions |
| `Section` | `frontend/src/components/layout/Section.jsx` | Heading + optional "see all" link + content |
| `JourneyStrip` | `frontend/src/components/layout/JourneyStrip.jsx` | The 5 steps as cards, with done ticks |
| `NextStepCard` | `frontend/src/components/layout/NextStepCard.jsx` | "Next step" card |
| `LinkButton` | `frontend/src/components/common/LinkButton.jsx` | A link that looks like a button (no button inside a link) |
| `EmptyState` | `frontend/src/components/common/EmptyState.jsx` | Icon, one line, one button |
| Tests | `frontend/test/journey.test.mjs` | Journey order, routes exist, next-step logic, copy rules |
