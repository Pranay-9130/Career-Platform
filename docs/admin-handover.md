# Admin handover guide

For the AspirePath founder and anyone who runs the admin panel. Sign in with an admin account and open `/admin/dashboard`. Every admin write is recorded in the Action Log.

## Admin pages

| Page | Path | What it is for |
|---|---|---|
| Admin Dashboard | `/admin/dashboard` | Totals at a glance and quick links |
| Platform Metrics | `/admin/metrics` | Sign ups, active users, feature use over time |
| Career Insights | `/admin/insights` | Which roles and skills students pick, common gaps |
| Moderate Projects | `/admin/projects` | Approve, ask for changes on, or reject submitted projects |
| Live Projects | `/admin/project-catalog` | Feature or unpublish published projects |
| Project Reports | `/admin/project-reports` | Reports from students about a project; unpublish asks first and tells the owner |
| Manage Jobs | `/admin/jobs` | Add, edit and close jobs and internships; open a job to see its applicants |
| Job applicants | `/admin/jobs/:id/applicants` | Change applicant status, export CSV, notify students about the job once |
| Students Directory | `/admin/students` | Student list with profile completion |
| User Accounts | `/admin/users` | Roles and access; click a row to see the student's profile and activity |
| Resume Templates | `/admin/templates` | Upload, edit, turn on or off, and see download counts for templates |
| Placement Preparation | `/admin/placement-preparation` | Roles, topics and guide PDFs: upload, replace, preview, publish, archive |
| Career Roles | `/admin/career-roles` | Roles students target in Skill Intelligence and Career Discovery, with skills, roadmap stages and learning links |
| Feature Announcements | `/admin/announcements` | "What's new" notes shown to students |
| Email Students | `/admin/emails` | Bulk email with audience filters; a repeat of the same email within 30 minutes is blocked |
| Action Log | `/admin/audit-log` | Who changed what and when |
| Settings | `/admin/settings` | Resume builder formats (names, descriptions, on or off, usage) and other switches |
| Monitoring | `/admin/monitoring` | Database, email and AI status, request counts |
| Marketplace | `/admin/marketplace` | Review free project listings before students see them; pause new listings |

## Common tasks

### Add a career role
1. Open Career Roles and press Add role.
2. Give a title, a domain and a one line description.
3. Add skills. For each: category, roadmap stage (1 to 4), time to learn, and optional learning links (full `https://` addresses).
4. Press Add role. Students see it in the role picker right away.
- Built-in roles can be edited, hidden or reset to the original. Roles you added can be deleted only when no student targets them; otherwise hide them.
- If someone else saved in the meantime, you get a message to refresh. Nothing is overwritten.

### Add or replace a placement guide PDF
1. Open Placement Preparation and pick the role, then the topic.
2. Upload a PDF, or use Replace on an existing guide. Preview it, then Publish.
3. Archive hides a guide from students without deleting it. Turn on "Show archived" to restore it.

### Resume templates
- Upload a PDF or Word file with Direct upload, or press the load button to add the six built-in templates (Classic Professional, Modern Accent, Minimal Clean, Technical Engineer, Fresher One Page, Experienced Professional). Each comes as PDF and Word with a preview. Templates already in the list, and your edits to them, are kept.
- From a server shell the same thing runs with `python scripts/seed_resume_templates.py` in `backend`.

### Notify students about a job
Open the job's applicants page, use "Notify students", choose in-app and or email, check the recipient count, confirm. A job can be announced once.

### Marketplace
Students list a published project with a ZIP file. Every listing is free. Approve, ask for changes (with a note), or reject. Approved listings appear at `/marketplace`; students press "Get it free" and then download.

## Seed commands (run in `backend`)

| Command | What it does |
|---|---|
| `python scripts/seed_placement_guides.py` | Adds the written placement guides as published PDFs |
| `python scripts/seed_resume_templates.py` | Adds the six built-in resume templates |
| `python scripts/provision_admin.py` | Creates or promotes an admin account |

All three are safe to run again.

## Known limitations

- Monitoring counters are per server process and reset on every deploy or restart.
- Database migrations do not run on Render yet. New tables are created at start up; new columns on old tables are added by the start up column list in `backend/app/main.py`. Setting the Render pre-deploy command to `alembic upgrade head` (after one `alembic stamp`) is still to do.
- There is no staging site. Changes go from local tests straight to production.
- The Render free plan sleeps after 15 minutes without traffic; the first request after that takes up to a minute. An external ping on `/health` every 10 minutes, or a paid plan, fixes it.
- AI features (mentor chat, advice, skill extraction) use Gemini free tier keys. When the daily quota runs out they fall back to built-in answers.
- Built-in resume template files are stored under the admin account that loaded them. Do not delete that account; load them again from another admin if you must.
- Marketplace has no payments by design. Listings, claims and downloads only.

See [deployment.md](deployment.md) for hosting and environment settings, and [rollback.md](rollback.md) to undo a release.
