# AspirePath combined product upgrade

## Release scope

The implementation uses the existing React/Vite dashboard, FastAPI API, college membership and placement profile flows, and SQLAlchemy/Alembic persistence. The existing Study Library remains accessible using its existing routes and PDF access checks.

### College verification

- College administrators configure institutional-email, roster and manual verification independently. Institutional email remains on by default. Roster and manual verification default off. Verified student-only institutional domains auto-link as soon as the email is proven, regardless of the old auto-approval setting. Exact verified roster matches auto-link. Shared or ambiguous domains and unmatched personal-email requests are reviewed by the college TPU team.
- Roster managers must be approved placement faculty for the specified college or a platform admin. The CSV template opens in Excel, and native single-sheet .xlsx imports use the same validation and confirmation flow. Imports require a validated preview token and explicit confirmation. Missing rows remain untouched. Linked records require review for identity or academic changes. Audit records retain the event type, operator and counts without copying roster contents.
- Roster matching requires the student's exact verified login email, normalized roll number, active authorized record and an unconflicted account. The account is linked in the same transaction and empty placement profile academic fields may be prefilled. Membership does not verify grades or placement eligibility.
- An existing registered student with a matching, consented pending manual request may be linked when the confirmed roster is imported. An account without a supplied roll number must complete the linking form. Importing a roster does not create users.
- Institution policy changes and membership decisions use existing audit logs. The migration adds partial unique indexes for claiming email and college/roll combinations and a permanent roster claim constraint.

### Career Discovery

The reviewed bank is versioned by stable item IDs and session snapshots. The initial adaptive plan uses 15 questions, prioritizes ranked interest domains and balances contrasting domains. Saved answers can trigger up to five additional reviewed questions. Session IDs protect against stale submissions and retakes archive results. Repeated questions may be necessary until the reviewed bank expands.

Suitability uses ranked interest (45), preferred activity (35) and optional challenge enjoyment (20). We renormalize available factors rather than treating missing evidence as failure. Primary domain matches carry full interest relevance, related domains carry partial relevance. Readiness uses relevant technical evidence (50), declared skills compared against the canonical role catalog (30) and optional challenge performance (20). At least two relevant technical responses are required for a readiness estimate. Low domain coverage is provisional.

Students can compare recommendations, explore the complete available catalog, try role challenges, confirm a role, download an identifier-free text report and review prior attempts. The selected role is synchronized with Skill Intelligence and preparation. The existing seven stages remain, with shared resume and application-tracking status retained during a role change.

These measures are pilot guidance. They are not calibrated psychometric instruments, hiring probabilities or placement eligibility inputs.

### Interactive preparation

- A confirmed role drives technical practice topics and skill priorities. General preparation does not require college membership or Career Discovery.
- Practice, aptitude, timed mocks and daily challenges use reviewed server-graded item snapshots. Timed mock answers and keys remain hidden until submission or expiry. Each finished attempt is immutable and repeat submission returns the same result.
- Question-bank CSV and single-sheet Excel imports support preview, validation, stable IDs, immutable revisions, archive, restore as a new version and student reports. Existing attempts retain their original version. New questions require human review before publishing.
- Readiness shows recent unique technical and aptitude question evidence plus coverage and revision priorities. Overall readiness remains unavailable until comparable evidence exists for the remaining applicable dimensions. Weekly goals, local UTC offset, in-app reminders and daily completion measure participation.
- Text practice covers technical, HR, project, resume, managerial, coding-prompt and communication tracks. Students may review the rubric or explicitly consent to AI feedback when enabled. Gemini requests are bounded and uncached. Failed or invalid assessments fall back to self-review without assigning a score.
- Company preparation tracks use admin-maintained provenance and review dates. Faculty can add a checklist for a scoped drive and review aggregate preparation counts. Student drive lists use existing campus eligibility checks.

## Staging and pilot rollout

1. Create an isolated staging database or an authorized Neon branch with synthetic records. Keep existing production records out of the test environment.
2. Apply the additive migration using `alembic upgrade head` from `backend`. The expected revision is `f9a0b1c20032`. Check for pre-existing duplicate claiming memberships before applying the unique indexes.
3. Run `python scripts/validate_migrations.py`, the full backend pytest suite, `npm test`, and `npm run build` in the frontend. Use the repository's supported Node version on CI. Test general and campus-scoped journeys with student, faculty and admin accounts.
4. In Admin Settings, enable adaptive Career Discovery and interactive preparation on staging. Optional AI feedback is separately disabled by default. Enable it only where Gemini quota and consent have been reviewed. Production defaults for the two new pilot modules are disabled until an admin enables them.
5. Enable roster and manual verification for a single approved pilot college with authorized student records. Institutional email verification and faculty review of placement profiles remain required as applicable. Exercise missing/duplicate/claimed roster rows and existing manual requests.
6. Review pilot completion rates, manual queue size, import errors, practice coverage, question quality, recommendation usefulness, observed latency and AI quota usage. Set targets after establishing baselines.
7. Roll out individual flags gradually. Monitor errors and the migration revision in Admin Monitoring.

## Rollback and remaining dependencies

Disable interactive preparation, adaptive assessment and AI feedback from Admin Settings. Disable new roster/manual requests per college. Existing records and practice histories are retained. Revert the code only after checking schema compatibility. The migration downgrade removes newly added tables and columns, so it is suitable for synthetic staging or restoration from a tested backup; preserve pilot data before considering a production downgrade.

Production readiness requires verifying the migration and transaction/lock behavior on an authorized PostgreSQL staging instance and obtaining genuine faculty/student pilot feedback. The local SQLite migration and test suite do not establish production database concurrency behavior.

The optional coding feature uses a separate worker with Docker execution restrictions, visible examples, hidden test cases, authenticated server-to-server communication, rate limits and per-test results. Production must provision a dedicated isolated host and approve the runner before enabling the flag. Voice practice records and plays audio locally; optional transcription requires explicit consent and configured AI. Audio is not persisted by AspirePath. Opt-in weekly email reminders skip globally opted-out accounts and claim each local week once. Faculty topic analytics aggregate recent unique responses, suppressing groups smaller than three learners. Calibration, larger reviewed content banks and genuine college pilot feedback require institutional validation. The current reviewed bank is a foundational pilot bank.

The GitHub Actions workflow creates an isolated PostgreSQL staging database and a disposable Linux execution worker, runs migrations and all regression checks, then exercises authenticated API and browser workflows. It uses only synthetic test accounts and local credentials, and does not contact production infrastructure. The live Render/Vercel staging environment still requires separate account access if persistent hosted staging is desired.

## Local verification

- Backend regression suite: 818 tests passed.
- Frontend regression suite: 619 tests passed; Vite production build and SEO prerender passed.
- SQLite Alembic upgrade, downgrade to the previous revision, and re-upgrade passed. A synthetic prior user, approved membership, policy defaults and completed assessment survived the upgrade.
- Isolated local browser smoke tests exercised admin policy and roster preview/confirmation, mobile student roster linking, target role confirmation, practice grading, adaptive career assessment, refresh/resume, overview and career comparison. The final career smoke test reported no browser page errors.
- PostgreSQL staging, live Gemini quota/provider behavior and an authorized Aurora pilot remain deployment gates.

## Optional feature configuration

Admin Settings includes separate disabled-by-default options for isolated coding, voice interviews, and opt-in weekly preparation emails. Configure `CODING_RUNNER_URL` and `CODING_RUNNER_TOKEN` on the backend only, and the matching `ASPIRE_RUNNER_TOKEN` on the dedicated worker. See `coding-runner/README.md` for isolation, capacity and operational requirements. Keep voice transcription and email delivery disabled until provider capacity/consent has been reviewed.

### CR-02 direct linking correction

Verified student-only institutional emails or exact roster matches immediately approve membership. The student is directed to the existing Placement Profile. Previously verified pending links are re-evaluated when the student opens My college, with the same domain, roster and conflict checks. Shared-domain or unmatched personal-email claims remain with the college TPU team.
