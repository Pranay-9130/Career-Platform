# Changelog

One entry per batch. Newest at the top.

## Batch E: Lists, auth, polish

- **Branch:** `ux/simplify`
- **Planned push:** Tue 15 Dec 2026
- **Pushed:** Wed 2 Dec 2026, all batches together in `d53b1c6` (PR #4)
- **Preview:** _add Vercel preview URL_

### Changed
| Page | Before | After |
|---|---|---|
| Projects | Marketing hero: "50+ Production Project Blueprints", "Build Real-World Projects That Get You Hired"; "Searching catalog..." | Plain header "Student projects" with "Add a project"; "Loading projects..."; plain duration filter labels ("1 to 2 weeks") |
| Jobs | Hero: "Verified Student Opportunities", "Launch Your Career With Curated Tech Roles"; 8 filter groups always open, above the results on mobile | Plain header "Jobs and internships"; on mobile filters sit behind "Show filters"; 3 main filters visible, the other 5 behind "More filters"; "Showing 6 jobs"; plain empty state |
| Resume Templates | Eyebrow badge, blue heading, spinner with "Loading templates..." | Plain header, "Check my resume score" link, skeleton cards with a note that the first load can take up to 30 seconds |
| College Survival Kit | Eyebrow badge above each calculator title | Small plain label |
| Login and Register | "Authenticating...", "Sign In", "Create Account" | "Signing in...", "Sign in", "Create account"; after 5 seconds a note says the server is starting and can take up to 30 seconds |

- New `frontend/src/hooks/useSlowHint.js`.

### Same as before
Search, every filter, sorting, pagination, bookmarks, job apply flow, template preview and download, login, register and the error messages from `services/authErrors.js`.

### QA
- [x] `npm test`: 159 passed
- [x] `npm run build` passed
- [x] Projects, Jobs, Templates checked at desktop and 375 px (local backend); Jobs filter toggles work; no sideways scroll
- [x] `git diff b4a89c6 -- frontend/src/services backend/app frontend/tailwind.config.js frontend/public` is empty
- [ ] Vercel preview reviewed by client

## Batch D: Tool pages

- **Branch:** `ux/simplify`
- **Planned push:** Sat 12 Dec 2026
- **Pushed:** Wed 2 Dec 2026, all batches together in `d53b1c6` (PR #4)
- **Preview:** _add Vercel preview URL_

### Changed
| Page | Before | After |
|---|---|---|
| Skill Intelligence | Hero with eyebrow badges, glow blobs, "Personalized Engineering Competency System", 4 KPI cards | `PageHeader` ("Change role", "Add skills from my resume"), one summary card (role, match, must-have skills, learning progress), plain tab subtitles, next step card |
| ATS Resume Analyzer | Centered header with "AI-Powered" badge; 7 result blocks stacked | `PageHeader`, "Step 1: Choose a check", plain mode text, results in 3 tabs (Summary, Keywords and skills, Suggestions), estimate note, next step card |
| Career Discovery | "Interactive Career Discovery" badge, dark gradient result banner | Plain header "Find your career path", light result card, plain step text |
| Placement Preparation | Hero with badge | Plain header, "Start practising" buttons, next step card |

- Jargon removed in Skill Intelligence: "Deterministic Match Score" to "Match score", "Transparent Scoring Methodology" to "How we score", "Verified Learning Resources" to "Free learning resources", and similar.

### Same as before
Every request, upload, analysis, reassessment, mentor chat and modal works the same way. Only the layout around them changed.

### QA
- [x] `npm test`: 159 passed
- [x] `npm run build` passed
- [x] Skill Intelligence and ATS checked logged in (local backend, test account)
- [ ] Vercel preview reviewed by client


## Batch C: Student area

- **Branch:** `ux/simplify`
- **Planned push:** Wed 9 Dec 2026
- **Pushed:** Wed 2 Dec 2026, all batches together in `d53b1c6` (PR #4)
- **Preview:** _add Vercel preview URL_

### Changed
| Screen | Before | After |
|---|---|---|
| Sidebar | Workspace, Career Tools, Explore Platform; "NEW" badges; "Student Workspace" label | Dashboard; Your 5 steps (numbered 1 to 5); More tools; My stuff |
| Top bar | "Workspace" breadcrumb; long labels | "Dashboard" breadcrumb; plain labels |
| Dashboard | About 12 sections: welcome card, discovery summary, 4 KPI cards, readiness meter, criteria modal, skill summary card, placement widget, quick actions, what's new, college kit (5 cards), 2 overview cards, recent applied table, activity timeline, recommendations with filter | 6 parts: Your next step, Your progress (5 steps with ticks + career summary), At a glance (3 cards), Recent applications + Recommended for you, What's new, College Survival Kit strip |

- The "Learn" tick uses `skillIntelligenceService.getDashboardSummary()`, the same request the removed `SkillIntelligenceSummaryCard` made. No new API calls.
- Removed `components/dashboard/SkillIntelligenceSummaryCard.jsx` (no other users).
- Tests updated: see `decisions.md` ("Tests updated in Batch C").

### Same as before
Welcome modal, What's New popup and tracking, Career Discovery start and dismiss, refresh, every count and score. All data comes from the same service calls.

### QA
- [x] `npm test`: 159 passed
- [x] `npm run build` passed
- [x] Logged in with a throwaway account on a local SQLite backend (no production data): welcome modal, What's New popup, next step, progress, at a glance, lists and sidebar checked
- [ ] Vercel preview reviewed by client

## Batch B: Public pages

- **Branch:** `ux/simplify`
- **Planned push:** Sat 5 Dec 2026
- **Pushed:** Wed 2 Dec 2026, all batches together in `d53b1c6` (PR #4)
- **Preview:** _add Vercel preview URL_

### Changed
| Page | Before | After |
|---|---|---|
| Navbar | Home, Features (5 tools with jargon badges), Projects, Jobs, Templates, About, Contact; 8-link account menu | Home, Tools, Projects, Jobs, Templates, About; 5-link account menu; flat mobile menu |
| Footer | 4 columns, design system link, fake "All systems operational" | Brand + Tools, Explore, Company |
| Home | 9 sections, 818 words | 7 sections, 311 words |
| About | 8 sections, 837 words | 5 sections, 226 words |
| `/features/ats-analyzer`, `/features/skill-intelligence`, `/features/placement-preparation`, `/features/college-survival-kit` | Long marketing pages with sample scores | Shared explainer, about 150 words each |

- New `components/layout/FeatureExplainer.jsx`.
- `index.html` title and social titles: em dash replaced with "|".
- Deleted `components/home/HeroProductPreview.jsx` (unused after Home rewrite).
- Tests updated: see `decisions.md` (2026-12-01, "Tests updated in Batch B").

### Same as before
All URLs. Home still loads the latest 3 jobs and 3 projects with the same service calls. Colours, fonts and logo unchanged.

### QA
- [x] `npm test`: 159 passed
- [x] `npm run build` passed
- [x] Home, About, ATS explainer checked at desktop and 375 px; mobile menu opens and lists every page; no sideways scroll
- [ ] Vercel preview reviewed by client

## Batch A: Foundation + security

- **Branch:** `ux/simplify`
- **Planned push:** Wed 2 Dec 2026
- **Pushed:** Wed 2 Dec 2026, all batches together in `d53b1c6` (PR #4)
- **Preview:** _add Vercel preview URL_

### Changed
- Added `frontend/src/constants/journey.js`, the single source for the 5 journey steps, the tool list and next-step logic.
- Added layout pieces: `PageHeader`, `Section`, `JourneyStrip`, `NextStepCard` (`frontend/src/components/layout/`).
- Added `LinkButton` and `EmptyState` (`frontend/src/components/common/`).
- `Button.jsx` now exports `buttonClasses()` so links can share button styles. Button output is unchanged.
- Added `frontend/test/journey.test.mjs`.
- Removed `backend/postgres_export.sql` (real accounts and password hashes) and `backend/dev.db` from the repo.
- `.gitignore` now blocks local databases and data exports.
- Added `docs/ux-revamp/`.

### Not changed
No visible UI change. No backend logic, API or database change. Live data is untouched.

### Client follow-up
Change the admin password. Decide on purging the export from git history (see `release-plan.md`).
