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
    shared_order_columns = {
        "order_code": "VARCHAR(100) NOT NULL DEFAULT ''",
        "brand": "VARCHAR(150) NOT NULL DEFAULT ''",
        "adjustment_kind": "VARCHAR(40) NOT NULL DEFAULT ''",
        "priority": "VARCHAR(10) NOT NULL DEFAULT 'medium'",
        "color": "VARCHAR(10) NOT NULL DEFAULT ''",
        "width_cm": "FLOAT",
        "height_cm": "FLOAT",
        "product_unit": "TEXT CHECK (product_unit IN ('cm', 'in'))",
        "prices_address_logos": "TEXT NOT NULL DEFAULT ''",
        "gs_code": "VARCHAR(100) NOT NULL DEFAULT ''",
        "status": "VARCHAR(20) NOT NULL DEFAULT 'pending'",
        "assigned_to": "TEXT NOT NULL DEFAULT '[]'",
        "working_notes": "TEXT NOT NULL DEFAULT ''",
        "hold_reason": "TEXT NOT NULL DEFAULT ''",
        "delivery_date": "DATE",
        "delivered_by": "TEXT NOT NULL DEFAULT '[]'",
        "delivery_notes": "TEXT NOT NULL DEFAULT ''",
    }
    additions = {
        "orders": dict(shared_order_columns),
        "deleted_orders": dict(shared_order_columns, attachment_metadata="JSON"),
        "order_attachments": {"thumbnail_name": "VARCHAR(255) NOT NULL DEFAULT ''"},
    }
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

        for table in ("orders", "deleted_orders"):
            if not inspector.has_table(table):
                continue
            cols = {column["name"] for column in inspector.get_columns(table)}
            if {"finished", "status"} <= cols:
                connection.execute(text(f"UPDATE {table} SET status = 'done' WHERE finished AND (status IS NULL OR status = '' OR status = 'pending')"))
                connection.execute(text(f"UPDATE {table} SET status = 'pending' WHERE NOT finished AND (status IS NULL OR status = '')"))
            if {"width_cm", "product_unit"} <= cols:
                connection.execute(text(f"UPDATE {table} SET product_unit = 'cm' WHERE width_cm IS NOT NULL AND product_unit IS NULL"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
