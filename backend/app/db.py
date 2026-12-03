from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    pass


def _make_engine(url: str):
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    # Hosted Postgres (Neon) closes idle connections, so test them before use.
    return create_engine(url, pool_pre_ping=True, pool_recycle=300)


engine = _make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def apply_lightweight_migrations():
    """Add safe columns for deployments that predate Alembic migrations."""
    additions = {
        "orders": {"order_code": "VARCHAR(100) NOT NULL DEFAULT ''", "adjustment_kind": "VARCHAR(40) NOT NULL DEFAULT ''", "priority": "VARCHAR(10) NOT NULL DEFAULT 'medium'", "color": "VARCHAR(10) NOT NULL DEFAULT ''", "width_cm": "FLOAT", "height_cm": "FLOAT"},
        "deleted_orders": {"order_code": "VARCHAR(100) NOT NULL DEFAULT ''", "adjustment_kind": "VARCHAR(40) NOT NULL DEFAULT ''", "priority": "VARCHAR(10) NOT NULL DEFAULT 'medium'", "color": "VARCHAR(10) NOT NULL DEFAULT ''", "width_cm": "FLOAT", "height_cm": "FLOAT"},
        "order_attachments": {"thumbnail_name": "VARCHAR(255) NOT NULL DEFAULT ''"},
    }
    additions["deleted_orders"]["attachment_metadata"] = "JSON"
    with engine.begin() as connection:
        board_type = "TEXT" if connection.dialect.name == "sqlite" else "NUMERIC"
        for table in ("orders", "deleted_orders"):
            additions[table].update(
                board_width=board_type,
                board_height=board_type,
                board_unit="TEXT CHECK (board_unit IN ('cm', 'in'))",
            )
        inspector = inspect(connection)
        for table, columns in additions.items():
            if not inspector.has_table(table):
                continue
            existing = {column["name"] for column in inspector.get_columns(table)}
            for name, definition in columns.items():
                if name not in existing:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
