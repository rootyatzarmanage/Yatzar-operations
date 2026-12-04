from pydantic import AliasChoices, Field
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Yatzar Operations API"
    API_V1_PREFIX: str = "/api/v1"
    DEBUG: bool = True
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/yo_db"
    DEFAULT_SUPER_ADMIN_USERNAME: str = "superadmin"
    DEFAULT_SUPER_ADMIN_EMAIL: str = "admin@yatzar.com"
    DEFAULT_SUPER_ADMIN_PASSWORD: str = "ChangeMe123!"
    SESSION_SECRET: str = "change-this-session-secret"
    SECRET_BOX_KEY: str | None = None
    RSVP_SECRET: str | None = None
    ALLOW_LEGACY_SESSIONS: bool = True
    TRUST_PROXY_HEADERS: bool = False
    LOGIN_MAX_FAILS_PER_IDENTIFIER: int = 5
    LOGIN_MAX_FAILS_PER_IP: int = 20
    LOGIN_WINDOW_SECONDS: int = 600
    PERMISSION_CACHE_TTL_SECONDS: int = Field(default=60, ge=1)
    SEARCH_MIN_CHARS: int = Field(default=2, ge=1)
    SESSION_COOKIE_NAME: str = "yatzar_session"
    SESSION_COOKIE_SECURE: bool = False
    SESSION_COOKIE_SAMESITE: str = "lax"
    SESSION_MAX_AGE: int = 60 * 60 * 24 * 30
    FRONTEND_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    FRONTEND_URL: str = "http://localhost:5173"
    PUBLIC_API_URL: str = "http://localhost:8000/api/v1"
    MAIL_MAILER: str = "smtp"
    MAIL_HOST: str = Field(default="", validation_alias=AliasChoices("MAIL_HOST", "SMTP_HOST"))
    MAIL_PORT: int = Field(default=587, validation_alias=AliasChoices("MAIL_PORT", "SMTP_PORT"))
    MAIL_USERNAME: str = Field(default="", validation_alias=AliasChoices("MAIL_USERNAME", "SMTP_USER"))
    MAIL_PASSWORD: str = Field(default="", validation_alias=AliasChoices("MAIL_PASSWORD", "SMTP_PASSWORD"))
    MAIL_ENCRYPTION: str = "TLS"
    MAIL_FROM_ADDRESS: str = Field(default="", validation_alias=AliasChoices("MAIL_FROM_ADDRESS", "SMTP_FROM"))
    MAIL_FROM_NAME: str = "Yatzar Operations"
    MAIL_TIMEOUT: float = Field(default=30, gt=0, le=120)
    MAIL_WORKER_ENABLED: bool = True
    SEED_ON_STARTUP: bool = False
    MAIL_POLL_SECONDS: float = Field(default=30, ge=1)
    MAIL_MAX_IDLE_SECONDS: float = Field(default=3600, ge=1)
    MAIL_BATCH_SIZE: int = Field(default=50, ge=1)
    MAIL_SEND_DELAY_MS: int = Field(default=0, ge=0)
    MAIL_MAX_PER_TICK: int = Field(default=200, ge=1)
    MAIL_MAX_ATTEMPTS: int = Field(default=5, ge=1)
    MAIL_TIMEZONE: str = "Asia/Kolkata"
    EMAIL_TRACKING_BASE_URL: str = ""
    EMAIL_TRACKING_SECRET: str = ""
    TEAMS_TENANT_ID: str = Field(default="", validation_alias=AliasChoices("TEAMS_TENANT_ID", "MICROSOFT_TENANT_ID", "MS_TENANT_ID"))
    TEAMS_CLIENT_ID: str = Field(default="", validation_alias=AliasChoices("TEAMS_CLIENT_ID", "MICROSOFT_CLIENT_ID", "MS_CLIENT_ID"))
    TEAMS_CLIENT_SECRET: str = Field(default="", validation_alias=AliasChoices("TEAMS_CLIENT_SECRET", "MICROSOFT_CLIENT_SECRET", "MS_CLIENT_SECRET"))
    TEAMS_REDIRECT_URI: str = "http://localhost:8000/api/v1/meeting-providers/teams/callback"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_production_secrets(self):
        if not self.DEBUG:
            if len(self.SESSION_SECRET) < 32 or self.SESSION_SECRET == "change-this-session-secret":
                raise ValueError("SESSION_SECRET must be at least 32 characters and non-default when DEBUG is false")
            if self.DEFAULT_SUPER_ADMIN_PASSWORD in {
                "ChangeMe123!", "replace-this-before-deployment", "admin", "password", "changeme",
            }:
                raise ValueError("DEFAULT_SUPER_ADMIN_PASSWORD must be changed when DEBUG is false")
        return self


settings = Settings()
