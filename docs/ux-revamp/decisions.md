# Decisions

Newest at the bottom. Each entry: date, decision, reason.

## 2026-12-01: UX only for this engagement
Scope is layouts, copy, navigation and states. No backend, database, colour, font or logo changes. Resume Builder and Marketplace are later phases.

## 2026-12-01: Keep every existing URL
About 100 students use the site and links are shared and indexed. Pages change in place; no route is removed or renamed. `/features/*` explainer routes stay (also pinned by `featuresNavbar.test.mjs`).

## 2026-12-01: Student data is never touched
Requested by the developer for the client's 100 live users. No backend, database, migration or service-layer changes. Pages keep every existing data call; only the layout around them changes. Nothing is sent to new services. See the "Data safety" section in `README.md` and the checks in `qa-checklist.md`.

## 2026-12-01: Five journey steps, not six
The brief's journey ends in "Earn", which needs the Marketplace. Until it ships the journey is Discover, Learn, Build, Prepare, Apply. Add "Earn" to `constants/journey.js` when the Marketplace launches.

## 2026-12-01: One file owns the journey and tool names
`frontend/src/constants/journey.js` holds step names, tool names, routes and button text. Pages must not hard-code these. It has no React imports so it can be unit tested (`test/journey.test.mjs`).

## 2026-12-01: LinkButton instead of Button inside Link
The old pattern `<Link><Button/></Link>` puts a button inside an anchor, which is invalid HTML and confuses keyboard and screen reader users. `LinkButton` reuses the same classes through `buttonClasses()` exported from `Button.jsx`, so it looks identical.

## 2026-12-01: Remove the production database export from the repo
`backend/postgres_export.sql` contained real accounts and password hashes, and `backend/dev.db` was a local database. Both are deleted and `.gitignore` now blocks `*.db`, `*.sqlite*`, `*_export.sql` and `*.dump`. Removing them from git history needs a force-push, so the client decides and does that. The client must also change the admin password.

## 2026-12-01: Lockfile is out of sync (pre-existing)
`npm ci` fails because `package-lock.json` does not match `package.json` (`picomatch`). Local installs use `npm install` without committing the lockfile change. Not fixed in this branch to avoid an unrelated dependency change on a live site; flag to the client.

## 2026-12-01: APK files stay
The APK is hosted on the GitHub Release `android-v1.0.0`. `/api/download/android-apk` and the old `/downloads/*.apk` paths redirect there.

## 2026-12-01: Keep the module names students know
The first draft renamed modules ("Skill check", "Resume check"). Reverted: about 100 students already know "Skill Intelligence", "ATS Resume Analyzer" and the rest, the client's brief uses these names, and tests pin them. Only the jargon around the names changes. Glossary updated in `ux-rules.md`.

## 2026-12-01: Navbar is Home, Tools, Projects, Jobs, Templates, About
Contact moved to the footer, the About page and the mobile menu. Templates stays top-level because the brief asks for a clear Templates entry point. The account menu now has only Dashboard, My projects, Add a project, My applications, Profile and public profile; the rest live in the student sidebar. The "Home" link was never shown as active (it compared the path to an empty string); fixed.

## 2026-12-01: Tools menu list stays literal in the navbar
`test/featuresNavbar.test.mjs` and `test/careerDiscovery.test.mjs` check the navbar source for the tool names and `/features/*` paths, so the menu list is written out in `PublicNavbar.jsx` instead of being generated from `journey.js`. Descriptions match `journey.js` word for word.

## 2026-12-01: One gradient moment on Home
The Home hero keeps "Prepare for placements." in the existing `text-gradient-brand` class. It is the brand's look and the single allowed gradient moment. All other gradient text, glow orbs and dotted backgrounds are removed.

## 2026-12-01: Feature pages share one layout
`components/layout/FeatureExplainer.jsx` replaces five hand-built marketing pages that showed sample scores. Signed-out visitors get "Sign up, it's free" with `?redirect=` to the tool, which `RegisterPage` and `LoginPage` already support. `PublicResumeBuilderPage` now redirects to `/templates` (the route already did).

## 2026-12-01: Tests updated in Batch B
- `survivalKit.test.mjs`: removed checks for the old navbar description and "NEW" badge; now checks the Tools active state covers `/college-survival-kit`.
- `careerDiscovery.test.mjs`: replaced the check for a "Pillar 2" code comment with checks that Home promotes Career Discovery and renders the shared tool list.

## 2026-12-01: Log in link hidden below 640 px in the header
At 340 to 360 px the header overflowed. On small screens "Log in" lives in the mobile menu; "Get started" and the menu button stay visible.

## 2026-12-01: Removed `HeroProductPreview`
The sample dashboard card on Home showed made-up numbers labelled as real. The component had no other users and was deleted.

## 2026-12-01: Dashboard keeps a small College Survival Kit strip
The plan moved the kit off the dashboard. In practice one row of 5 links costs little and students use the attendance calculator often, so a compact strip stays at the bottom. `survivalKit.test.mjs` already expects it.

## 2026-12-01: Dashboard step ticks
A step is done when: Discover = Career Discovery completed; Learn = a target role is set in Skill Intelligence; Build = at least one project; Prepare = an ATS score exists; Apply = at least one active application. Logic lives in `getCompletedSteps()` in `constants/journey.js` and is unit tested.

## 2026-12-01: Removed dashboard pieces
Readiness meter and criteria modal, 4 KPI cards (now 3), placement prep widget, quick action cards, project and application overview cards, activity timeline, recommendation filter. Their information is in the journey strip, the "At a glance" cards, or one click away in the sidebar. No data or API was removed.

## 2026-12-01: Tests updated in Batch C
- `careerDiscovery.test.mjs`: sidebar groups renamed ("Your 5 steps", "More tools"); dashboard start card copy changed from "Your Career Journey Starts Here!" and "Your Career Guidance Is Waiting!" to "Your career journey starts here" plus `NextStepCard` once dismissed; quick actions bar replaced by `JourneyStrip`. "Start Career Discovery", "View My Career Roadmap", "Recommended Roles", "Key Strengths" and "Skill Gaps to Prioritize" are still asserted and still shown.

## 2026-12-01: Sidebar step 5 opens the public Jobs page
Same as before the revamp ("Find Jobs" already linked to `/jobs`). Kept so applying works the same way.

## 2026-12-01: ATS results in tabs
Health check: Summary (scores and summary), Keywords and skills (skills found, missing info), Suggestions (section tips, recommendations, bullet rewrites). Job match: Summary (scores), Keywords and skills (matched and missing), Suggestions (gaps and rewrites). A new result always opens on Summary.

## 2026-12-01: Career Discovery result banner is light
The dark slate and indigo gradient banner was the only dark block in the student area. It is now a white card with the same information.

## 2026-12-01: Slow-server hint lives in the page, not in services
The Render backend can take about 8 seconds or more to wake up. Login and Register now show "The server is starting up..." once a request has run for 5 seconds (`hooks/useSlowHint.js`). `services/authErrors.js` is not changed, so the data and error layer stays exactly as before.

## 2026-12-01: Jobs filters
Work mode, opportunity type and domain stay visible. Experience, graduation batch, candidate type, qualification and "featured only" sit behind "More filters". Below 1024 px the whole panel is behind "Show filters" so results come first. All filter state and requests are unchanged.

## 2026-12-01: Projects keeps search and quick domain chips
They are useful and short. Only the marketing hero and false claims were removed.
