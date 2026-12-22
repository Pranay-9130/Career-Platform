from typing import List, Union
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, model_validator, field_validator

class Settings(BaseSettings):
    # App Information
    PROJECT_NAME: str = "Student Career Platform"
    ENVIRONMENT: str = "development"
    CODING_RUNNER_URL: str = ""
    CODING_RUNNER_TOKEN: str = ""
    PORT: int = 8000
    DEBUG: bool = True
    FRONTEND_DIST_DIR: str = ""
    RENDER_EXTERNAL_URL: str = ""
    # Vercel preview deployments of this project end with the owner's team suffix.
    VERCEL_PREVIEW_SUFFIX: str = "-pranaykumarr800-8830s-projects.vercel.app"
    ALLOWED_ORIGINS: Union[List[str], str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "https://aspirepath.vercel.app",
    ]
    FRONTEND_URL: str = Field(
        default="http://localhost:5173",
        description="Public frontend base URL for sitemap and canonical links",
    )

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug_flag(cls, value):
        """Accept the boolean and environment-name values used by common hosts."""
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"1", "true", "yes", "on", "debug", "development", "dev"}:
                return True
            if normalized in {"0", "false", "no", "off", "release", "production", "prod"}:
                return False
        return value

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def parse_allowed_origins(cls, v):
        if isinstance(v, str):
            v_str = v.strip()
            if v_str.startswith("[") and v_str.endswith("]"):
                import json
                try:
                    parsed = json.loads(v_str)
                    return [str(o).rstrip("/") for o in parsed if o]
                except Exception:
                    return [
                        o.strip().rstrip("/")
                        for o in v_str.strip("[]").split(",")
                        if o.strip()
                    ]
            return [
                o.strip().rstrip("/")
                for o in v_str.split(",")
                if o.strip()
            ]
        elif isinstance(v, list):
            return [str(o).rstrip("/") for o in v if o]
        return v

    @field_validator("ADMIN_EMAILS", mode="before")
    @classmethod
    def parse_admin_emails(cls, v):
        if isinstance(v, str):
            v_str = v.strip()
            if v_str.startswith("[") and v_str.endswith("]"):
                import json
                try:
                    parsed = json.loads(v_str)
                    return [str(o).strip().lower() for o in parsed if o]
                except Exception:
                    return [o.strip().lower() for o in v_str.strip("[]").split(",") if o.strip()]
            return [o.strip().lower() for o in v_str.split(",") if o.strip()]
        elif isinstance(v, list):
            return [str(o).strip().lower() for o in v if o]
        return v

    # Database Configuration (PostgreSQL on Render via env var, SQLite for local dev)
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./career_platform.db",
        description="Async database connection string"
    )
    SYNC_DATABASE_URL: str = Field(
        default="sqlite:///./career_platform.db",
        description="Synchronous database connection string for migrations"
    )

    @model_validator(mode="after")
    def assemble_database_urls(self):
        database_url_configured = "DATABASE_URL" in self.model_fields_set
        if self.RENDER_EXTERNAL_URL:
            if "FRONTEND_URL" not in self.model_fields_set:
                self.FRONTEND_URL = self.RENDER_EXTERNAL_URL.rstrip("/")
            self.ALLOWED_ORIGINS = list(dict.fromkeys([
                *self.ALLOWED_ORIGINS, self.RENDER_EXTERNAL_URL.rstrip("/"),
            ]))
        if "FRONTEND_URL" in self.model_fields_set and self.FRONTEND_URL:
            frontend_clean = self.FRONTEND_URL.rstrip("/")
            if frontend_clean not in self.ALLOWED_ORIGINS:
                self.ALLOWED_ORIGINS = list(dict.fromkeys([*self.ALLOWED_ORIGINS, frontend_clean]))
        url = self.DATABASE_URL
        if url.startswith("sqlite://") and not url.startswith("sqlite+aiosqlite://"):
            url = url.replace("sqlite://", "sqlite+aiosqlite://", 1)
        elif url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql://") and not url.startswith("postgresql+asyncpg://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        
        # Asyncpg uses 'ssl=require' instead of psycopg2's 'sslmode=require'
        if "postgresql+asyncpg://" in url and "sslmode=" in url:
            url = url.replace("sslmode=", "ssl=")
        
        # Asyncpg does not support libpq's channel_binding parameter
        if "channel_binding=" in url:
            import re
            url = re.sub(r"[?&]channel_binding=[^&]+", "", url)
            if "?" not in url and "&" in url:
                url = url.replace("&", "?", 1)
        self.DATABASE_URL = url

        sync_url = self.SYNC_DATABASE_URL
        if "SYNC_DATABASE_URL" not in self.model_fields_set:
            sync_url = url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
            sync_url = sync_url.replace("sqlite+aiosqlite://", "sqlite://", 1)
            sync_url = sync_url.replace("ssl=", "sslmode=")
        if sync_url.startswith("postgres://"):
            sync_url = sync_url.replace("postgres://", "postgresql+psycopg://", 1)
        elif sync_url.startswith("postgresql+asyncpg://"):
            sync_url = sync_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
        elif sync_url.startswith("postgresql://"):
            sync_url = sync_url.replace("postgresql://", "postgresql+psycopg://", 1)
        self.SYNC_DATABASE_URL = sync_url

        production_names = {"production", "prod", "release"}
        # Never expose API docs or echo SQL (with bound parameters) in production
        # just because DEBUG was left unset.
        if self.ENVIRONMENT.strip().lower() in production_names and "DEBUG" not in self.model_fields_set:
            self.DEBUG = False
        weak_secrets = {
            "development_secret_change_in_production_minimum_64_characters_random_hex",
            "replace_with_a_secure_random_64_character_hex_key",
        }
        if self.ENVIRONMENT.strip().lower() in production_names and (
            len(self.JWT_SECRET) < 32 or self.JWT_SECRET in weak_secrets
        ):
            raise ValueError("JWT_SECRET must be a unique high-entropy secret in production.")
        if self.ENVIRONMENT.strip().lower() in production_names:
            if not database_url_configured:
                raise ValueError("DATABASE_URL must be explicitly configured in production.")
            if not self.DATABASE_URL.startswith("postgresql+asyncpg://"):
                raise ValueError("Production DATABASE_URL must use PostgreSQL.")
        return self

    # Security & Tokens
    JWT_SECRET: str = "development_secret_change_in_production_minimum_64_characters_random_hex"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    ADMIN_USERNAME: str = "pranay"
    ADMIN_EMAIL: str = "pranay@careerplatform.com"
    # Comma-separated admin emails tried first on admin-username login.
    ADMIN_EMAILS: Union[List[str], str] = [
        "pranay@careerplatform.com",
        "admin@careerplatform.com",
    ]

    # Google Authentication (OAuth2 / Identity Services)
    GOOGLE_CLIENT_ID: str = ""

    # Email & OTP
    RESEND_API_KEY: str = Field(default="", description="Official Resend API Key (re_...)")
    EMAIL_PROVIDER: str = "resend"  # "resend", "smtp", "sendgrid", or "console"
    EMAIL_API_KEY: str = ""
    EMAIL_FROM: str = "noreply@careerplatform.com"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False
    OTP_EXPIRE_MINUTES: int = 5
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_COOLDOWN_SECONDS: int = 60

    # Where public contact-form inquiries are forwarded. Empty disables forwarding.
    CONTACT_EMAIL: str = ""

    # Number of reverse proxies in front of the API that append to X-Forwarded-For.
    # Production path is browser -> Vercel rewrite -> Render, so 2.
    TRUSTED_PROXY_COUNT: int = 2
    # Shared with the Vercel proxy; unset keeps the old behaviour (see client_ip).
    EDGE_PROXY_SECRET: str = ""

    # Google Gemini AI (Backend Only). See app/services/gemini_client.py.
    GEMINI_API_KEY: str = ""
    # Extra keys, comma or newline separated; merged with GEMINI_API_KEY and rotated.
    GEMINI_API_KEYS: str = ""
    # Job discovery. The Jooble key lives only in the backend environment.
    JOOBLE_API_KEY: str = ""
    JOOBLE_DAILY_LIMIT: int = 100
    YOUTH4WORK_PER_MINUTE_LIMIT: int = 60
    # gemini-2.5-flash is closed to new projects; the lite alias tracks the current lite model.
    GEMINI_MODEL: str = "gemini-flash-lite-latest"
    # Tried in order when the primary model is overloaded, missing or out of quota.
    GEMINI_FALLBACK_MODELS: str = "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-latest"
    GEMINI_MAX_CONCURRENCY: int = 4
    GEMINI_QUEUE_TIMEOUT_SECONDS: float = 8.0
    GEMINI_CACHE_TTL_SECONDS: int = 3600

    # Storage (only "database" is implemented; the bucket settings are reserved)
    STORAGE_PROVIDER: str = "database"
    STORAGE_BUCKET: str = "student-career-platform-uploads"
    STORAGE_REGION: str = "us-east-1"
    STORAGE_ACCESS_KEY: str = ""
    STORAGE_SECRET_KEY: str = ""
    STORAGE_ENDPOINT_URL: str = ""

    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
