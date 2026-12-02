# Screen Plan

Status: `todo`, `done` (committed on `ux/simplify`), `live` (merged to main).

## Batch A: foundation + security

| Item | Status |
|---|---|
| `constants/journey.js`, layout components, `LinkButton`, `EmptyState`, `journey.test.mjs` | done |
| Remove `backend/postgres_export.sql` and `backend/dev.db`; extend `.gitignore` | done |
| `docs/ux-revamp/*` | done |

## Batch B: public pages

| Screen | File | Before | After | Status |
|---|---|---|---|---|
| Public navbar | `components/navbar/PublicNavbar.jsx` | Home, Features (5), Projects, Jobs, Templates, About, Contact | Home, Tools (menu), Projects, Jobs, Templates, About. Contact in footer and mobile menu | done |
| Footer | `components/footer/PublicFooter.jsx` | 4 columns incl. design system link and a fake "All systems operational" status | Brand + 3 columns: Tools, Explore, Company | done |
| Home | `pages/public/HomePage.jsx` | 9 sections, 818 words, sample dashboard card | Hero, How it works, All tools, College Survival Kit, Latest jobs, Student projects, Closing CTA. 311 words | done |
| About | `pages/public/AboutPage.jsx` | 8 sections, 837 words, 8-step journey | Header, Why we built it, The five steps, What we care about, Colleges. 226 words | done |
| Feature explainers | `pages/public/features/*.jsx` | Marketing pages with sample scores | `FeatureExplainer`: what it does, how it works (3 steps), what you get, next step. About 150 words each | done |

## Batch C: student area

| Screen | File | Before | After | Status |
|---|---|---|---|---|
| Sidebar | `layouts/StudentLayout/index.jsx` | Workspace, Career Tools, Explore Platform; "NEW" badges; "Student Workspace" label | Dashboard, Your 5 steps (numbered), More tools, My stuff | done |
| Top bar | `components/navbar/StudentNavbar.jsx` | "Workspace" breadcrumb, "Dashboard Overview", "Profile & Settings" | "Dashboard" breadcrumb, plain labels | done |
| Dashboard | `pages/student/DashboardPage.jsx` | About 12 sections, readiness meter, 4 KPI cards, quick actions, activity timeline | Your next step, Your progress, At a glance, Recent applications + Recommended, What's new, College Survival Kit strip | done |

## Batch D: tool pages

| Screen | File | Before | After | Status |
|---|---|---|---|---|
| Skill check | `pages/student/SkillIntelligencePage.jsx` | Hero + 4 KPI cards + tabs | Page header with 2 actions, one summary card, tabs, next step | done |
| Resume check | `pages/student/AtsAnalyzerPage.jsx` | Header with badge, mode cards, upload, 7 stacked result blocks | Page header, "Step 1: Choose a check", upload, results in 3 tabs, estimate note, next step | done |
| Career quiz | `pages/student/CareerDiscoveryPage.jsx` | Dark gradient result banner, jargon step text | Light result card, plain step text | done |
| Interview prep | `pages/student/PlacementPrep*.jsx` | Hero with badge | Plain header, role cards, next step | done |

## Batch E: lists, auth, polish

| Screen | File | Change | Status |
|---|---|---|---|
| Projects | `pages/public/ProjectsPage.jsx` | Plain header with "Add a project", plain filter labels, "Loading projects..." | done |
| Jobs | `pages/public/JobsPage.jsx` | Plain header, "Show filters" on mobile, 3 filters visible plus "More filters" | done |
| Templates | `pages/public/TemplatesPage.jsx` | Plain header, skeleton cards, slow first load note | done |
| Login / Register | `pages/auth/*.jsx` | Slow-server hint after 5 s, sentence-case buttons | done |
| College Survival Kit | `pages/public/CollegeSurvivalKitPage.jsx` | No eyebrow badge; explainer page has no gradient text | done |
