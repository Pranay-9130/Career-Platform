# Feature Audit

Reviewed 1 December 2026 against the code (`ux/simplify` branch base `b4a89c6`) and the live site.

Verdicts: **Keep** (works, small tidy), **Simplify** (keep the feature, cut the page down), **Move** (keep, but show it somewhere else), **Hide** (remove from view, keep code or route).

## Student features

| Feature | Journey step | Verdict | What changes | Why |
|---|---|---|---|---|
| Career Discovery | 1 Discover | Keep | Cleaner header, plain copy | Clear flow already, saves answers |
| Skill Intelligence | 2 Learn | Simplify | Remove hero and 4 KPI cards; page header with role picker; keep tabs | Useful, but the actual result is buried |
| Projects showcase | 3 Build | Keep | Plain headings, simpler filters | Real student content |
| ATS Resume Analyzer | 4 Prepare | Simplify | 3 clear steps; results grouped instead of 7 stacked blocks | High value, too much on screen at once |
| Placement Preparation | 4 Prepare | Keep | Standard page header | Already simple |
| Resume Templates | 4 Prepare | Keep | Loading skeleton for slow first load | Works |
| Jobs | 5 Apply | Simplify | Heading, 2 filters visible, rest behind "More filters" | 8 filter groups open at once is too much |
| My applications | 5 Apply | Keep | Plain labels | Core value |
| Saved | none | Keep | Lives under "My stuff" in the sidebar | Low cost |
| Profile | none | Keep | Plain labels | Works |
| College Survival Kit | none | Move | Smaller: one strip on Home and on the dashboard; still in nav, sidebar and footer | Useful utility, not part of the journey |
| What's New announcements | none | Keep | Compact on dashboard | Admin uses it to announce features |
| Dashboard | all | Simplify | About 12 sections down to 5 | Students did not know where to start |

## Public site

| Item | Verdict | Why |
|---|---|---|
| Home sample dashboard card (`HeroProductPreview`) | Hide | Sample data labelled as "authentic student metrics" |
| Home "Why AspirePath" block | Hide | Jargon; its message is now the journey strip |
| Home institutional block | Move to About | Not for students |
| Feature pages `/features/*` demo scores | Simplify | Fake scores confused students; now a plain explainer |
| About page | Simplify | 837 words, an 8-step journey that differed from Home |
| `/design-system` footer link | Hide link | Developer page; route kept |
| "Resume Builder" mentions | Hide (Dec 1) | Feature was switched off then. Builder went live 4 to 6 Dec 2026, so its links are back |
| "Six Powerful Tools" (7 cards) | Fix | Count was wrong |
| "50+ Production Project Blueprints" | Fix | Not true |
| "Join thousands of students" | Fix | Not provable |

## Not touched

| Item | Why |
|---|---|
| Admin portal | Out of scope; must keep working |
| Backend and database | UX-only job |
| Resume Builder backend API (`backend/app/api/routes/resumes.py`) | Kept; now used by the live builder |
| Android app (`android/`) | Out of scope |
