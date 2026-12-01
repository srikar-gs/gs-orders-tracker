"""Settings read from environment variables (and a .env file in the project root)."""
import os
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")  # real environment variables always win over .env


def parse_users(raw: str) -> dict[str, str]:
    """'alice:pw1,bob:pw2' -> {'alice': 'pw1', 'bob': 'pw2'}. Passwords can't contain commas."""
    users: dict[str, str] = {}
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        name, sep, password = part.partition(":")
        name = name.strip().lower()
        if not sep or not name or not password:
            raise ValueError("USERS must look like 'name:password,name2:password2'")
        users[name] = password
    return users


def normalize_database_url(url: str) -> str:
    """Neon/Heroku style URLs ('postgres://' or 'postgresql://') -> SQLAlchemy + psycopg 3."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


@dataclass(frozen=True)
class Settings:
    dev: bool
    database_url: str
    secret_key: str
    users: dict[str, str]
    timezone: str
    frontend_dist: str
    token_max_age: int  # seconds
    object_storage_endpoint: str
    object_storage_access_key: str
    object_storage_secret_key: str
    object_storage_bucket: str
    object_storage_region: str


def load_settings(env=os.environ) -> Settings:
    dev = env.get("APP_ENV", "").lower() == "dev"
    users_raw = env.get("USERS", "")
    secret = env.get("SECRET_KEY", "")

    if dev:
        secret = secret or "dev-secret-not-for-production"
    elif not secret:
        raise RuntimeError(
            "Set a long random SECRET_KEY, or set APP_ENV=dev for local development."
        )

    return Settings(
        dev=dev,
        database_url=normalize_database_url(env.get("DATABASE_URL", "sqlite:///./orders.db")),
        secret_key=secret,
        users=parse_users(users_raw) if users_raw.strip() else {},
        timezone=env.get("APP_TIMEZONE", "Asia/Kolkata"),
        frontend_dist=env.get("FRONTEND_DIST", str(PROJECT_ROOT / "frontend" / "dist")),
        token_max_age=60 * 60 * 24 * int(env.get("TOKEN_DAYS", "30")),
        object_storage_endpoint=env.get("OBJECT_STORAGE_ENDPOINT", env.get("AWS_ENDPOINT_URL_S3", "")),
        object_storage_access_key=env.get("OBJECT_STORAGE_ACCESS_KEY", env.get("AWS_ACCESS_KEY_ID", "")),
        object_storage_secret_key=env.get("OBJECT_STORAGE_SECRET_KEY", env.get("AWS_SECRET_ACCESS_KEY", "")),
        object_storage_bucket=env.get("OBJECT_STORAGE_BUCKET", "uploads"),
        object_storage_region=env.get("OBJECT_STORAGE_REGION", env.get("AWS_REGION", "us-east-1")),
    )


settings = load_settings()


def today_local() -> date:
    """Today's date in the shop's timezone (servers usually run in UTC)."""
    return datetime.now(ZoneInfo(settings.timezone)).date()
