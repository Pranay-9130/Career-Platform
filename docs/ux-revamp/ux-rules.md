# UX Rules

Follow these on every page. If a rule blocks something sensible, write the exception in `decisions.md`.

## 1. Page anatomy

Every page follows the same three parts:

```
PageHeader      title + one line + up to 2 actions
Sections        at most 4, each with a short heading
NextStepCard    "Next step: ..." (tool pages and dashboard)
```

- One `h1` per page, which is the `PageHeader` title.
- Page width: `max-w-6xl mx-auto px-4 sm:px-6 lg:px-8`. Vertical rhythm: `space-y-10` between sections on app pages, `space-y-16` on public pages.
- Cards: `bg-white rounded-card border border-slate-200`. Highlighted card: `border-brand-border` or `border-brand-primary`.
- One primary button per view. Everything else is `outline` or a text link.
- Links that look like buttons use `LinkButton`. Never put a `<Button>` inside a `<Link>`.

## 2. Brand (do not change)

- Colours come only from the existing palette: `brand-*` tokens and the Tailwind `slate`, `blue` and `cyan` shades already used.
- Fonts: `font-display` (Plus Jakarta Sans) for headings, Inter for body.
- Logo files and logo markup in the navbars stay exactly as they are.

## 3. Remove while touching a page

- Decorative glow blobs, dotted grid backgrounds, blur orbs
- Gradient text (headings use a solid `text-slate-900`). One exception: the Home hero line uses the existing `text-gradient-brand` class as the single brand moment
- Small uppercase "eyebrow" badges above headings
- Fake or sample data presented as real (demo scores, sample students)
- Repeated sections (the same thing said twice on one page)

## 4. Copy rules

1. One sentence under each heading. Most card text is 12 words or fewer.
2. Every card ends in one button that starts with a verb: "Check my resume", "Find jobs".
3. Use words a second-year student uses.
4. No numbers we cannot prove ("thousands of students", "50+ projects").
5. Never mention a feature that is switched off (Resume Builder until it ships).
6. Scores are estimates. Say so once, plainly, where a score is shown.
7. No em dashes or en dashes in visible text. Use a comma, a full stop, or "to".
8. Sentence case for headings and buttons ("Find jobs", not "Find Jobs").

### Word limits

| Page | Target |
|---|---|
| Home | 350 words or fewer |
| About | 300 words or fewer |
| Feature explainer pages | 150 words or fewer |
| Tool page header | 25 words or fewer |

## 5. Names and glossary

**Module names stay the same.** About 100 students already know these names and the client's brief uses them:
Career Discovery, Skill Intelligence, ATS Resume Analyzer, Placement Preparation, College Survival Kit, Resume Templates, Projects, Jobs.

Only the jargon around them changes:

| Old | New |
|---|---|
| Project Hub / Blueprints / Showcase Blueprints | Projects / Student projects |
| Verified Student Opportunities | Jobs and internships |
| Applications Tracker / Kanban pipeline | My applications |
| Saved Bookmarks / Saved Workspace | Saved |
| Deterministic scoring / mathematical formula | How we score |
| Readiness score / Career readiness meter | Your progress (5 steps) |
| Dashboard Overview / Workspace Overview | Dashboard |
| Profile & Settings | Profile |
| Interactive AI / Deterministic AI badges | (remove) |

### Banned words

deterministic, blueprint, vector, matrix, benchmark, verifiable, engineered, production-grade, authentic, seamless, powerful, unlock, supercharge

## 6. States

- **Loading:** skeleton cards in the shape of the real content. Never "Showing 0 results" while loading.
- **Slow server:** if a request runs past 5 seconds, show "The server is starting up. This can take up to 30 seconds."
- **Empty:** `EmptyState` with one line and one button.
- **Error:** what happened, plus one thing to do ("Try again" or a link).

## 7. Mobile and accessibility

- Check every changed page at 375 px wide.
- Filters go in a collapsible panel on mobile.
- Every interactive element is reachable by keyboard and shows a visible focus ring.
- Icons next to text get `aria-hidden="true"`. Icon-only buttons get an `aria-label`.
- Keep body text at least `text-sm` on `bg-white` or `bg-brand-bg` with `text-slate-600` or darker.

## 8. Tests that pin copy or markup

Some tests read source files and look for exact strings. Before renaming anything, search `frontend/test/` for it. If a pinned label changes for a good reason, update the test and log it in `decisions.md`.

Known pins:

- `featuresNavbar.test.mjs`: navbar text "ATS Resume Analyzer", "Skill Intelligence", "Placement Preparation", "College Survival Kit"; `/features/*` and `/templates` links; logo `srcSet="/logo.webp"`, `src="/logo.png"`, `onError=`; footer `/features/*` and `/templates` links
- `announcements.test.mjs`: Dashboard imports `WhatsNewModal` and `WhatsNewDashboardWidget`
- `dashboardResumeStatus.test.mjs`: resume status view model text
