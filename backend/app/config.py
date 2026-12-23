from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parent.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    APP_NAME: str = "FIXFAIR"
    DEBUG: bool = False

    DATABASE_URL: str = "sqlite:///./fixfair.db"

    SECRET_KEY: str = "dev-only-insecure-secret-change-in-production-fixfair"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    SESSION_COOKIE_NAME: str = "fixfair_session"
    CSRF_COOKIE_NAME: str = "fixfair_csrf"
    CSRF_HEADER_NAME: str = "X-CSRF-Token"
    SESSION_TTL_HOURS: int = 12

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE_MB: int = 5

    LOGIN_MAX_ATTEMPTS: int = 5
    LOGIN_WINDOW_MINUTES: int = 15
    VISITOR_SUBMISSION_MAX: int = 3
    VISITOR_SUBMISSION_WINDOW_MINUTES: int = 10

    MAX_TECHNICIANS_PER_EVENT: int = 30
    MAX_ACTIVE_REPAIRS_PER_TECH: int = 1
    MAX_WS_CONNECTIONS_PER_ACCOUNT: int = 5

    ENABLE_DEMO_MODE: bool = True
    DEMO_ORGANISER_PASSWORD: str = "FixFairOrg!2026"
    DEMO_TECHNICIAN_PASSWORD: str = "FixFairTech!2026"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        if not p.is_absolute():
            p = Path(__file__).resolve().parent.parent / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
