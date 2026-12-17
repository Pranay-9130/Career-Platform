# AspirePath

Live at [aspirespath.com](https://aspirespath.com). Repository: Career-Platform.

> **“From your first project to your first job.”**

A career platform for students and the colleges that place them. Students move through:

$$\textbf{DISCOVER} \longrightarrow \textbf{BUILD} \longrightarrow \textbf{SHOWCASE} \longrightarrow \textbf{PREPARE} \longrightarrow \textbf{APPLY} \longrightarrow \textbf{GET HIRED}$$

---

## 1. Mission & Vision

### Mission
To help every student discover their potential, build practical skills, showcase their work, and access better career opportunities.

### Vision
To become a trusted career development platform for students worldwide, making career preparation and opportunities accessible to every student regardless of institutional background.

---

## 2. Core Modules & Features

### For students
- **Projects:** curated project ideas by domain and difficulty, a three step submission with screenshots, media and ZIP upload (no GitHub needed), bookmarks and a public portfolio at `/u/:username`.
- **Project marketplace:** every listed project is free; authors list, admins review, students get a copy into their library.
- **Resume builder:** split screen builder with live preview, ATS friendly and Technical formats, internships and achievements, PDF export and a template library.
- **ATS analyzer:** compares a resume with a job description using Google Gemini on the backend and suggests fixes.
- **Career discovery and skill tools:** role suggestions, a stage by stage roadmap, skill gaps, learning progress and a career mentor chat.
- **Placement prep:** role guides with topics and downloadable PDFs.
- **Jobs and applications:** jobs and internships with filters, saved jobs, and a tracker from Saved to Selected.
- **Campus placements:** link to your college, keep a placement profile, see and apply to your college's drives.
- **College survival kit:** CGPA and attendance calculators, including CGPA from semesters with decimal credits.
- **Accounts:** email and password or Sign in with Google, password reset by email code, "Keep me signed in", and account deletion from Profile.
- **Dashboard home:** signed-in people open on the dashboard (the marketing home page redirects there). It has an icon grid for every tool plus rows of internships, latest jobs, placement prep courses and new projects. On phones the workspace has app style bottom tabs (Home, Jobs, Projects, Resume, More).
- **Mobile app:** the website installs as an app on Android, iPhone and computers (see [Mobile app](#mobile-app) below).

### For placement staff
- **Placement dashboard** at `/placement`: what needs attention, drives (create, copy, close), student review, and college details. Staff land here after signing in.
- **Add your college:** an officer verifies an institutional email with a code and requests a new college; an admin approves it, which creates the college and gives the officer staff access.

### For admins
- Grouped admin menu with project review and reports, project catalog, marketplace review, colleges and college requests, jobs and applicants, placement prep, career roles, announcements, email to students, users, metrics, insights, monitoring, audit log and settings.

See [complete-features-guide.md](docs/complete-features-guide.md) and [campus-placements-guide.md](docs/campus-placements-guide.md) for walkthroughs.

### Mobile app
AspirePath is an installable web app (PWA). The app on a phone is the live website with its own icon and a full screen window, so every website update shows in the app the next time it opens. There is no APK and no Play Store listing to maintain.

How people install it (also shown at [aspirespath.com/download-app](https://aspirespath.com/download-app)):

| Device | Steps |
|---|---|
| Android | Open aspirespath.com in Chrome, tap **Get the app**, then **Install**. If no button shows: Chrome menu (three dots), **Install app** or **Add to Home screen**. |
| iPhone | Open aspirespath.com in Safari, tap **Share**, then **Add to Home Screen**, then **Add**. |
| Computer | Open aspirespath.com in Chrome or Edge, click the install icon in the address bar (or menu, **Install AspirePath**). |

How it works:
- `frontend/public/site.webmanifest` names the app, its colors and icons (`frontend/public/icons/`, square and maskable).
- `frontend/public/sw.js` is a small service worker. Pages always load from the network; only `offline.html` is cached for when there is no internet. It never caches API calls.
- `frontend/src/services/installApp.js` catches the browser's install offer at startup. `AppLink` (header, footer, home page) opens the install box in one tap, or the install page when the browser has no install offer. It hides inside the installed app.
- Old APK links (`/downloads/*.apk`, `/api/download/android-apk`) redirect to `/download-app`.

The old React Native app in `android/` is retired and no longer published. People who installed the old APK should uninstall it and install the app from the site.

---

## 3. Technology Stack

### Frontend
- **Framework:** React 18 with Vite 6 (function components, hooks, Context API)
- **Styling:** Tailwind CSS 3 with one brand blue; see [design-system.md](docs/design-system.md)
- **Routing:** React Router 7 with nested layouts, route guards and one navigation config for every menu
- **Icons:** Lucide React icons
- **HTTP Client:** Axios with centralized interceptors

### Backend
- **Framework:** Python 3.11+ / FastAPI
- **Architecture:** Layered Architecture (`routes` $\rightarrow$ `dependencies` $\rightarrow$ `services` $\rightarrow$ `repositories` $\rightarrow$ `models`)
- **API Spec:** OpenAPI / Swagger standard compliant
- **Validation:** Pydantic v2 schemas

### Database
- **Engine:** PostgreSQL 15+
- **ORM:** SQLAlchemy 2.0
- **Migrations:** Alembic

### Artificial Intelligence
- **Engine:** Google Gemini API, backend only, with key rotation and model fallback

### Storage & Infrastructure
- **Storage:** uploads are stored in the database today; S3 compatible storage settings are reserved
- **Hosting:** Vercel (frontend, aspirespath.com), Render with Docker (API), managed PostgreSQL. Migrations run on API start.

---

## 4. Repository Structure

```text
├── frontend/                 # React frontend application
│   ├── public/               # Public assets and favicon
│   └── src/                  # Source code
│       ├── assets/           # Static graphics & brand elements
│       ├── components/       # Common, navbar, footer, cards, forms, modals
│       ├── layouts/          # PublicLayout, StudentLayout, AdminLayout
│       ├── pages/            # Public, auth, student, and admin views
│       ├── routes/           # Router configuration & route guards
│       ├── services/         # Axios API service clients
│       ├── hooks/            # Custom React hooks
│       ├── context/          # React contexts (Auth, Toast, etc.)
│       ├── utils/            # Formatting and helper utilities
│       ├── constants/        # App constants and navigation config
│       └── seo/              # Page meta and sitemaps
│
├── backend/                  # FastAPI backend application
│   ├── app/
│   │   ├── api/              # API routes & dependency injection
│   │   ├── core/             # Config, security, database engine
│   │   ├── models/           # SQLAlchemy ORM models
│   │   ├── schemas/          # Pydantic validation schemas
│   │   ├── services/         # Business logic & AI/Email services
│   │   ├── repositories/     # Data access layer
│   │   ├── middleware/       # CORS, rate limiting, request logging
│   │   ├── utils/            # ZIP validators, file sanitizers, OTP crypto
│   │   ├── static/           # Bundled static files
│   │   └── main.py           # Application entrypoint
│   ├── tests/                # Unit, integration, and security test suites
│   ├── migrations/           # Alembic database migrations
│   ├── scripts/              # Server start, admin setup, migration checks
│   └── requirements.txt      # Python dependencies
│
├── docs/                     # Comprehensive architectural documentation
│   ├── product-requirements.md
│   ├── architecture.md
│   ├── design-system.md
│   ├── database-design.md
│   ├── api-documentation.md
│   ├── security.md
│   ├── deployment.md
│   ├── campus-placements-guide.md
│   └── rollback.md
│
├── progress/                 # 40-Day progress tracking
│   ├── development-roadmap.md
│   ├── day-01.md ... day-40.md
│
├── .env.example              # Sample environment variables
├── .gitignore                # Git ignore configuration
└── README.md                 # Project README
```

---

## 5. Local Setup & Getting Started

For production deployment, follow [deploy-now.md](docs/deploy-now.md).
The live setup serves the website from Vercel at aspirespath.com and proxies `/api`
to the Render API, which runs database migrations on start. See
[rollback.md](docs/rollback.md) to undo a release.

### Prerequisites
- Node.js 24.12+ and npm 10.9.4+ (Docker uses npm 10.9.4)
- Python 3.11+
- PostgreSQL 15+ (or local database instance)

### 1. Clone the repository
```bash
git clone https://github.com/Pranay-9130/Career-Platform.git
cd Career-Platform
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the root (or frontend/backend respective directories):
```bash
cp .env.example .env
```

### 3. Backend Setup
```bash
cd backend
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Unix:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Backend API interactive documentation will be available at `http://localhost:8000/docs`.

For local password-reset or optional verification email testing without an
external provider, set `EMAIL_PROVIDER=console` in `backend/.env`.

### 4. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Frontend development server will be available at `http://localhost:5173`.

### 5. Run the tests
Backend tests use an in-memory SQLite database and the console email provider,
so they need no PostgreSQL or API keys:
```bash
cd backend
pip install -r requirements.txt
python -m pytest -q
```

Frontend tests use the built-in Node test runner, then check the production build:
```bash
cd frontend
npm test
npm run build
```

### Authentication workflow

Public registration creates students only. Demo login accounts are not seeded.
Provision an administrator from `backend` with `py scripts/provision_admin.py`.
The script prompts for a password and stores its hash in the configured database.
`ADMIN_USERNAME` and `ADMIN_EMAIL` configure the administrator login alias and
internal email identity. Keep administrator passwords out of source control.

1. Register with email and password (or Sign in with Google) and continue to the dashboard; placement staff go to `/placement`.
2. Sign-ins issue a short-lived bearer token and a rotating HttpOnly refresh cookie regardless of optional email-verification status.
3. The client validates restored sessions on startup and automatically refreshes an expired access token once.
4. Signing out clears both browser storage and the refresh cookie.

The login and registration screens offer email and password, plus Google when `GOOGLE_CLIENT_ID` is set.
Password recovery continues to use the configured transactional email provider.

---

## 6. Environment Variables

Reference `.env.example` for the complete list of configuration parameters:
- `DATABASE_URL`: PostgreSQL connection string.
- `JWT_SECRET`: High-entropy key for signing access tokens.
- `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`: Transactional email service credentials.
- `GEMINI_API_KEY`, `GEMINI_API_KEYS`: Google Gemini key, plus optional extra keys (comma or newline separated) that are rotated when one hits its quota. Backend only.
- `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`: Model tried first, then the fallbacks in order.
- `GOOGLE_CLIENT_ID`: OAuth Web client ID for "Sign in with Google". Public value; the client secret is not used. Empty turns Google sign-in off.
- `STORAGE_PROVIDER`: Only `database` is implemented today. The bucket and key settings are reserved for object storage.

---

## 7. Security Highlights

- **Zero Client Credential Exposure:** AI keys and cloud storage secrets reside strictly on backend.
- **Untrusted ZIP Sandbox:** Uploaded student code archives are treated as hostile, inspected for magic headers (`PK\x03\x04`), size-checked, and never executed on application hosts.
- **Optional Verification Protection:** Optional 6-digit verification codes expire in 5 minutes, are hash-stored, attempt-limited, and rate-limited.
- **OWASP Compliance:** SQL injection prevention via SQLAlchemy ORM, XSS sanitization, and strict CORS whitelisting.

---

## 8. Development Roadmap

Development follows a structured **40-Day Development Plan** documented in detail in [`progress/development-roadmap.md`](progress/development-roadmap.md). Each development day is executed sequentially with strict acceptance criteria and regression verification.

---

## 9. License

Proprietary. All rights reserved.
