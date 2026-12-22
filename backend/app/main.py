from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
from app.core.config import settings
from app.core.middleware import SecurityHeadersMiddleware, PerformanceMonitoringMiddleware
from app.api.routes import api_router
import logging
from pathlib import Path
from fastapi.responses import FileResponse

logger = logging.getLogger(__name__)

# Columns added to existing tables after first deploy. Production builds its
# schema with create_all, which skips new columns on tables that already exist.
POSTGRES_COLUMN_UPGRADES = (
    "ALTER TABLE student_career_discoveries ADD COLUMN IF NOT EXISTS assessment_session VARCHAR(36)",
    "ALTER TABLE student_career_discoveries ADD COLUMN IF NOT EXISTS assessment_version VARCHAR(20)",
    "ALTER TABLE student_career_discoveries ADD COLUMN IF NOT EXISTS assessment_keys JSON",
    "ALTER TABLE student_career_discoveries ADD COLUMN IF NOT EXISTS challenge_results JSON",
    "ALTER TABLE institutions ADD COLUMN IF NOT EXISTS institutional_otp_enabled BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE institutions ADD COLUMN IF NOT EXISTS roster_enabled BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE institutions ADD COLUMN IF NOT EXISTS manual_enabled BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE student_memberships ADD COLUMN IF NOT EXISTS verification_route VARCHAR(20) NOT NULL DEFAULT 'institutional'",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_claiming_membership_roll ON student_memberships (institution_id, roll_number) WHERE status IN ('pending_approval', 'approved')",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_claiming_membership_email ON student_memberships (institutional_email) WHERE status IN ('pending_approval', 'approved')",
    "ALTER TABLE preparation_materials ADD COLUMN IF NOT EXISTS file_content BYTEA",
    "ALTER TABLE preparation_materials ADD COLUMN IF NOT EXISTS difficulty VARCHAR(20)",
    "ALTER TABLE preparation_materials ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ",
    "ALTER TABLE resumes ADD COLUMN IF NOT EXISTS internships JSON",
    "ALTER TABLE resumes ADD COLUMN IF NOT EXISTS achievements JSON",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS ownership_confirmed_at TIMESTAMPTZ",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS company_logo_url VARCHAR(500)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS company_website VARCHAR(500)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS recruiter_contact VARCHAR(300)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS employment_type VARCHAR(40)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS drive_type VARCHAR(40)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS work_mode VARCHAR(40)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS vacancies INTEGER",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS service_agreement VARCHAR(300)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS responsibilities TEXT",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS mandatory_skills JSON",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS preferred_skills JSON",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS notice_pdf_url VARCHAR(500)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS registration_open_at TIMESTAMPTZ",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS withdrawal_deadline TIMESTAMPTZ",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS registration_cap INTEGER",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS rounds JSON",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS registration_method VARCHAR(30) NOT NULL DEFAULT 'aspirepath'",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS external_registration_url VARCHAR(500)",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS custom_questions JSON",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS required_documents JSON",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS consent_text TEXT",
    "ALTER TABLE campus_drives ADD COLUMN IF NOT EXISTS cancel_reason TEXT",
    "ALTER TABLE eligibility_criteria ADD COLUMN IF NOT EXISTS mandatory_skills JSON",
    "ALTER TABLE eligibility_criteria ADD COLUMN IF NOT EXISTS preferred_skills JSON",
    "ALTER TABLE eligibility_criteria ADD COLUMN IF NOT EXISTS placed_student_policy VARCHAR(40)",
    "ALTER TABLE eligibility_criteria ADD COLUMN IF NOT EXISTS additional_rules TEXT",
    "ALTER TABLE eligibility_criteria ADD COLUMN IF NOT EXISTS enabled_criteria JSON",
    "ALTER TABLE eligibility_results ADD COLUMN IF NOT EXISTS override_result VARCHAR(20)",
    "ALTER TABLE eligibility_results ADD COLUMN IF NOT EXISTS override_reason TEXT",
    "ALTER TABLE eligibility_results ADD COLUMN IF NOT EXISTS override_by UUID",
    "ALTER TABLE eligibility_results ADD COLUMN IF NOT EXISTS override_at TIMESTAMPTZ",
    "ALTER TABLE placement_applications ADD COLUMN IF NOT EXISTS custom_answers JSON",
    "ALTER TABLE placement_applications ADD COLUMN IF NOT EXISTS round_results JSON",
    "ALTER TABLE placement_applications ADD COLUMN IF NOT EXISTS external_submitted_at TIMESTAMPTZ",
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application startup and shutdown lifecycle management.
    Initializes database schema and ensures all application tables exist.
    """
    if settings.ENVIRONMENT.strip().lower() in {"test"}:
        yield
        return

    from app.core.database import engine, Base, AsyncSessionLocal
    import app.models.career_discovery
    import app.models.announcement

    # Ensure tables exist safely across environments
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # create_all never adds columns to existing tables, so add them here on Postgres.
    if engine.dialect.name == "postgresql":
        from sqlalchemy import text
        for statement in POSTGRES_COLUMN_UPGRADES:
            try:
                async with engine.begin() as conn:
                    await conn.execute(text(statement))
            except Exception:
                logger.exception("Column upgrade failed: %s", statement)

    # Seed placement preparation defaults and repair existing materials
    try:
        async with AsyncSessionLocal() as session:
            from app.services.placement_prep_service import (
                seed_placement_preparation_defaults,
                repair_existing_materials,
            )
            from app.services.announcement_service import AnnouncementService
            await seed_placement_preparation_defaults(session)
            await repair_existing_materials(session)
            await AnnouncementService.seed_defaults_if_empty(session)
    except Exception as e:
        import logging
        logging.getLogger("uvicorn.error").warning("Placement preparation/announcement seed check: %s", e)

    # Apply the admin's career role changes before the first student request.
    try:
        async with AsyncSessionLocal() as session:
            from app.services.career_roles import refresh_career_roles
            await refresh_career_roles(session)
    except Exception as e:
        import logging
        logging.getLogger("uvicorn.error").warning("Career roles load: %s", e)

    import asyncio
    from app.services.account_deletion import purge_loop
    purge_task = asyncio.create_task(purge_loop(AsyncSessionLocal))
    from app.services.preparation_reminders import reminder_loop
    reminder_task = asyncio.create_task(reminder_loop(AsyncSessionLocal))

    if settings.ENVIRONMENT.strip().lower() in {"production", "prod", "release", "test"}:
        yield
        purge_task.cancel()
        reminder_task.cancel()
        return

    async with AsyncSessionLocal() as session:
        # Seed demo jobs for jobs & internship discovery if not present
        from sqlalchemy import select, func
        from app.models.job import Job
        from datetime import datetime, timezone, timedelta
        stmt_job_count = select(func.count(Job.id))
        job_count = (await session.execute(stmt_job_count)).scalar() or 0
        if job_count == 0:
            demo_jobs = [
                Job(
                    title="Frontend Software Engineer Intern",
                    company_name="Vercel",
                    company_logo_url="https://assets.vercel.com/image/upload/v1588863393/front/favicon/vercel/180x180.png",
                    company_website="https://vercel.com",
                    domain="Frontend",
                    job_type="Internship",
                    work_mode="Remote",
                    location="Remote (India / Global)",
                    stipend_or_salary="₹45,000/mo",
                    experience_level="Internship",
                    skills_required=["React", "TypeScript", "Next.js", "Tailwind CSS"],
                    description="Join Vercel's design systems and web framework team building the future of the Frontend Cloud. You will work closely with staff engineers optimizing component performance and developer experience.",
                    responsibilities=[
                        "Develop accessible, responsive UI primitives for Next.js starter templates.",
                        "Collaborate with senior designers and engineers to implement micro-interactions.",
                        "Write unit and end-to-end component tests using Vitest and Playwright.",
                    ],
                    requirements=[
                        "Currently enrolled in or recent graduate of a Computer Science or related degree.",
                        "Hands-on proficiency with React, TypeScript, and modern CSS frameworks.",
                        "Demonstrated personal portfolio projects or open-source contributions.",
                    ],
                    apply_url="https://vercel.com/careers",
                    is_active=True,
                    is_featured=True,
                    deadline=None,
                ),
                Job(
                    title="Junior Backend Developer",
                    company_name="Stripe",
                    company_logo_url="https://images.ctfassets.net/f60q1anpxzid/fidelity-hero/f2ea1c322b72f1cefb52199f7d4e51ec/stripe-logo.png",
                    company_website="https://stripe.com",
                    domain="Backend",
                    job_type="Full-time",
                    work_mode="Hybrid",
                    location="Bengaluru, Karnataka",
                    stipend_or_salary="₹12,00,000 - ₹15,00,000/yr",
                    experience_level="Entry Level",
                    skills_required=["Python", "FastAPI", "PostgreSQL", "Docker", "Redis"],
                    description="Stripe is expanding its payments infrastructure team. As an entry-level backend engineer, you will write robust APIs that power millions of financial transactions per minute worldwide.",
                    responsibilities=[
                        "Design and build resilient, high-throughput RESTful and RPC microservices.",
                        "Manage relational database schemas, migrations, and query indexing.",
                        "Participate in design reviews and incident post-mortems.",
                    ],
                    requirements=[
                        "Strong computer science fundamentals (data structures, algorithms, concurrency).",
                        "Proficiency in Python, Go, or Java with database query optimization experience.",
                        "Strong communication and collaborative problem-solving skills.",
                    ],
                    apply_url="https://stripe.com/jobs",
                    is_active=True,
                    is_featured=True,
                    deadline=None,
                ),
                Job(
                    title="AI Research & ML Engineering Intern",
                    company_name="Scale AI",
                    company_logo_url="https://scale.com/favicon.ico",
                    company_website="https://scale.com",
                    domain="AI / Machine Learning",
                    job_type="Internship",
                    work_mode="Onsite",
                    location="Hyderabad, Telangana",
                    stipend_or_salary="₹60,000/mo",
                    experience_level="Internship",
                    skills_required=["PyTorch", "Python", "Transformers", "NLP", "LLMs"],
                    description="Work directly with leading AI researchers benchmarking frontier foundation models, fine-tuning task-specific LLMs, and developing evaluation harness suites.",
                    responsibilities=[
                        "Train and evaluate transformer checkpoints using PyTorch and Hugging Face.",
                        "Curate synthetic data generation pipelines for multi-modal evaluation.",
                        "Document benchmark results and present insights to engineering leads.",
                    ],
                    requirements=[
                        "Experience training neural networks in PyTorch or JAX.",
                        "Familiarity with RLHF, LoRA, and LLM fine-tuning techniques.",
                        "Strong Python scripting and Linux environment fluency.",
                    ],
                    apply_url="https://scale.com/careers",
                    is_active=True,
                    is_featured=True,
                    deadline=datetime.now(timezone.utc) + timedelta(days=30),
                ),
                Job(
                    title="Full-Stack Software Engineer (New Grad)",
                    company_name="Datadog",
                    company_logo_url="https://img.datadoghq.com/img/favicon.ico",
                    company_website="https://datadoghq.com",
                    domain="Full-Stack Development",
                    job_type="Full-time",
                    work_mode="Remote",
                    location="Remote (India)",
                    stipend_or_salary="",
                    experience_level="Entry Level",
                    skills_required=["React", "Go", "TypeScript", "PostgreSQL", "Kubernetes"],
                    description="Datadog's Observability Platform team is seeking junior engineers passionate about building real-time telemetry dashboards and scalable telemetry ingestion endpoints.",
                    responsibilities=[
                        "Implement interactive dashboard widgets visualizing live telemetry metrics.",
                        "Maintain backend services handling high-frequency time-series data.",
                        "Collaborate with UX designers to refine data visualization workflows.",
                    ],
                    requirements=[
                        "Bachelor's degree in CS, Software Engineering, or equivalent practical experience.",
                        "Knowledge of web protocols, asynchronous programming, and REST APIs.",
                        "Experience building full-stack web applications with React.",
                    ],
                    apply_url="https://datadoghq.com/careers",
                    is_active=True,
                    is_featured=False,
                    deadline=None,
                ),
                Job(
                    title="Cloud Infrastructure & DevOps Intern",
                    company_name="Cloudflare",
                    company_logo_url="https://www.cloudflare.com/favicon.ico",
                    company_website="https://cloudflare.com",
                    domain="Cloud & DevOps",
                    job_type="Internship",
                    work_mode="Remote",
                    location="Pune, Maharashtra",
                    stipend_or_salary="₹35,000/mo",
                    experience_level="Internship",
                    skills_required=["Terraform", "Docker", "AWS", "Linux", "CI/CD"],
                    description="Help secure and accelerate the internet. Our Infrastructure Engineering team invites interns to contribute directly to edge edge routing, automated deployment pipelines, and zero-downtime infrastructure.",
                    responsibilities=[
                        "Automate CI/CD pipelines using GitHub Actions and container registries.",
                        "Write infrastructure-as-code definitions with Terraform.",
                        "Monitor edge cluster health and diagnostic alerts.",
                    ],
                    requirements=[
                        "Knowledge of Linux system administration and containerization (Docker).",
                        "Basic understanding of TCP/IP, DNS, and TLS handshakes.",
                        "Curiosity about distributed systems and edge networking.",
                    ],
                    apply_url="https://cloudflare.com/careers",
                    is_active=True,
                    is_featured=False,
                    deadline=datetime.now(timezone.utc) + timedelta(days=45),
                ),
                Job(
                    title="Junior Mobile Engineer (React Native)",
                    company_name="Airbnb",
                    company_logo_url="https://a0.muscache.com/airbnb/static/icons/apple-touch-icon-180x180.png",
                    company_website="https://airbnb.com",
                    domain="Mobile Development",
                    job_type="Full-time",
                    work_mode="Hybrid",
                    location="Gurugram, Haryana",
                    stipend_or_salary="₹14,00,000 - ₹18,00,000/yr",
                    experience_level="Entry Level",
                    skills_required=["React Native", "TypeScript", "iOS", "Android", "GraphQL"],
                    description="Join Airbnb's Guest Experience mobile engineering guild. You will craft fluid, accessible mobile screens that empower millions of travelers around the world.",
                    responsibilities=[
                        "Build native and cross-platform UI views adhering to design guidelines.",
                        "Integrate GraphQL client queries with Apollo and offline cache management.",
                        "Debug cross-device performance and animation framerate drops.",
                    ],
                    requirements=[
                        "Hands-on experience developing mobile applications using React Native.",
                        "Solid foundation in JavaScript/TypeScript and asynchronous event handling.",
                        "Portfolio of mobile project applications or app store releases.",
                    ],
                    apply_url="https://airbnb.com/careers",
                    is_active=True,
                    is_featured=False,
                    deadline=None,
                ),
            ]
            for j in demo_jobs:
                session.add(j)
            await session.commit()

        # Seed Placement Preparation roles, topics, and initial Python PDFs
        from app.services.placement_prep_service import seed_placement_preparation_defaults
        await seed_placement_preparation_defaults(session)

    yield
    purge_task.cancel()
    reminder_task.cancel()

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend API for Student Career Platform — From your first project to your first job.",
    version="0.1.0",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
    openapi_url="/openapi.json" if settings.DEBUG else None,
    lifespan=lifespan,
)

# CORS Middleware Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# OWASP Security Headers Middleware
app.add_middleware(SecurityHeadersMiddleware)

# HTTP Response Compression Middleware (compress JSON/text responses >= 1KB)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Request Latency & Performance Instrumentation Middleware
app.add_middleware(PerformanceMonitoringMiddleware)

@app.exception_handler(Exception)
async def unexpected_error(request, exc):
    # A bare 500 is plain text, so the page could only say "Something went wrong".
    # Send a JSON detail with a short code that matches this log line.
    import uuid
    from fastapi.responses import JSONResponse
    ref = uuid.uuid4().hex[:8]
    logger.exception("Unexpected error %s on %s %s", ref, request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": f"Something failed on our side. Try again in a minute. Code: {ref}"},
    )


# Register API Router & Root SEO endpoints
from app.api.routes.seo import router as seo_router
app.include_router(api_router)
app.include_router(seo_router)

@app.get("/", tags=["Root"])
async def root():
    """
    Root entrypoint verifying API service status.
    """
    if settings.FRONTEND_DIST_DIR:
        return FileResponse(Path(settings.FRONTEND_DIST_DIR) / "index.html", headers={"Cache-Control": "no-store"})
    return {
        "message": f"Welcome to {settings.PROJECT_NAME} API",
        "docs": "/docs" if settings.DEBUG else "disabled in production",
        "status": "online",
    }


@app.get("/health", tags=["Health"])
async def health_root():
    """
    Direct root health check endpoint for cloud orchestrators (Render, AWS, GCP).
    """
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "version": "0.1.0",
    }


if settings.FRONTEND_DIST_DIR:
    from app.core.frontend import FrontendFiles
    app.mount('/', FrontendFiles(directory=settings.FRONTEND_DIST_DIR, html=True), name='frontend')
