# Student Career Platform

> **“From your first project to your first job.”**

A production-grade, unified career development web platform engineered to help students move seamlessly through:

$$\textbf{DISCOVER} \longrightarrow \textbf{BUILD} \longrightarrow \textbf{SHOWCASE} \longrightarrow \textbf{PREPARE} \longrightarrow \textbf{APPLY} \longrightarrow \textbf{GET HIRED}$$

---

## 1. Mission & Vision

### Mission
To help every student discover their potential, build practical skills, showcase their work, and access better career opportunities.

### Vision
To become a trusted career development platform for students worldwide, making career preparation and opportunities accessible to every student regardless of institutional background.

---

## 2. Core Modules & Features

- **Project Discovery & Detail:** Curated project ideas categorized by domain, difficulty, and technology with comprehensive guides, prerequisites, and resource links.
- **Student Project Showcase:** Multi-step submission system allowing students to upload project details, screenshots, and ZIP archives without requiring GitHub knowledge.
- **Secure ZIP Ingestion:** Untrusted upload validation (magic bytes, 50MB ceiling, zip bomb defense, zero server execution).
- **Resume Builder & ATS Templates:** Two-pane split-screen builder with ATS-friendly templates and live updating preview.
- **ATS Analyzer (AI-Powered):** Compares student resumes against job descriptions using Google Gemini API on the backend with skill match breakdowns and actionable suggestions.
- **Jobs & Internships Catalog:** Curated entry-level jobs and internships with rich filtering by domain, stipend, and remote/hybrid work modes.
- **Application Tracker:** Kanban-style pipeline tracking application stages (`Saved` $\rightarrow$ `Applied` $\rightarrow$ `Interview` $\rightarrow$ `Selected`).
- **Student Profile & Public Portfolio:** Public portfolio showcase at `/u/:username` displaying verified, approved projects.
- **Immediate Account Access:** Email/password registration starts a secure session immediately; optional email verification remains available without blocking sign-in.
- **Admin Moderation Console:** Review queue for inspecting submissions, approving, requesting changes, or rejecting with feedback notes.

---

## 3. Technology Stack

### Frontend
- **Framework:** React.js 18+ (Functional Components, Hooks, Context API)
- **Styling:** Tailwind CSS with custom **Light Blue** palette (`#3B82F6`, `#60A5FA`, `#EFF6FF`, `#F8FBFF`, `#06B6D4`)
- **Routing:** React Router v6+ with nested layouts and route guards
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
- **Engine:** Google Gemini API (Strictly isolated on backend, zero client credential exposure)

### Storage & Infrastructure
- **Object Storage:** S3-compatible cloud storage (Cloudflare R2, AWS S3)
- **Hosting Target:** Vercel (Frontend), Render / Docker (Backend), Managed PostgreSQL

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
│       ├── constants/        # App constants and status maps
│       ├── types/            # Type definitions
│       └── styles/           # Tailwind configuration & global CSS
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
│   │   └── main.py           # Application entrypoint
│   ├── tests/                # Unit, integration, and security test suites
│   ├── migrations/           # Alembic database migrations
│   └── requirements.txt      # Python dependencies
│
├── docs/                     # Comprehensive architectural documentation
│   ├── product-requirements.md
│   ├── architecture.md
│   ├── design-system.md
│   ├── database-design.md
│   ├── api-documentation.md
│   ├── security.md
│   └── deployment.md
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
The default Render blueprint packages the website and API on one domain, with
database migrations, persistent ZIP storage, and revocable authentication sessions.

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

1. Register with email and password and continue directly to the dashboard.
2. Sign-ins issue a short-lived bearer token and a rotating HttpOnly refresh cookie regardless of optional email-verification status.
3. The client validates restored sessions on startup and automatically refreshes an expired access token once.
4. Signing out clears both browser storage and the refresh cookie.

The public login and registration screens use email and password authentication.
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
