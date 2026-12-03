from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import JSON, Boolean, CheckConstraint, Date, DateTime, Float, ForeignKey, Integer, Numeric, String, Text, TypeDecorator
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .config import today_local
from .db import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class BoardDimension(TypeDecorator):
    """Use native decimals in Postgres and lossless decimal strings in SQLite."""

    impl = Numeric
    cache_ok = True

    def load_dialect_impl(self, dialect):
        return dialect.type_descriptor(Text() if dialect.name == "sqlite" else Numeric())

    def process_bind_param(self, value, dialect):
        return str(value) if value is not None and dialect.name == "sqlite" else value

    def process_result_value(self, value, dialect):
        return Decimal(value) if value is not None and dialect.name == "sqlite" else value


class BoardSizeColumns:
    board_width: Mapped[Decimal | None] = mapped_column(BoardDimension(), nullable=True)
    board_height: Mapped[Decimal | None] = mapped_column(BoardDimension(), nullable=True)
    board_unit: Mapped[str | None] = mapped_column(Text, CheckConstraint("board_unit IN ('cm', 'in')"), nullable=True)


class Order(BoardSizeColumns, Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_date: Mapped[date] = mapped_column(Date, default=today_local, index=True)
    customer_name: Mapped[str] = mapped_column(String(200), index=True)
    product_name: Mapped[str] = mapped_column(String(150), default="", index=True)
    order_code: Mapped[str] = mapped_column(String(100), default="", index=True)
    product_size: Mapped[str] = mapped_column(String(100), default="")
    # product_size remains for existing records and quick search. New entries also retain
    # their dimensions separately so they can be edited without parsing display text.
    width_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Kept private for existing PostgreSQL installations that still require this legacy column.
    # It is always written as 0 and is no longer exposed by the API or UI.
    price: Mapped[float] = mapped_column(Float, default=0)
    uv: Mapped[bool] = mapped_column(Boolean, default=False)
    order_type: Mapped[str] = mapped_column(String(20), default="new")  # "new" | "adjustment"
    adjustment_kind: Mapped[str] = mapped_column(String(40), default="")
    priority: Mapped[str] = mapped_column(String(10), default="medium", index=True)
    color: Mapped[str] = mapped_column(String(10), default="")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    eta: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    details: Mapped[str] = mapped_column(Text, default="")
    finished: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(50), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )
    attachments: Mapped[list["OrderAttachment"]] = relationship(
        back_populates="order", cascade="all, delete-orphan", lazy="selectin"
    )


class OrderAttachment(Base):
    """Metadata stays in the database; the image bytes live in configured file/object storage."""

    __tablename__ = "order_attachments"

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    original_name: Mapped[str] = mapped_column(String(255))
    stored_name: Mapped[str] = mapped_column(String(255), unique=True)
    thumbnail_name: Mapped[str] = mapped_column(String(255), default="")
    content_type: Mapped[str] = mapped_column(String(100))
    size: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    order: Mapped[Order] = relationship(back_populates="attachments")

    @property
    def url(self) -> str:
        from .storage import public_url

        return public_url(self.stored_name)

    @property
    def thumbnail_url(self) -> str:
        from .storage import public_url

        # Old uploads did not have thumbnails. Their full file remains usable.
        return public_url(self.thumbnail_name or self.stored_name)

    @property
    def is_image(self) -> bool:
        return self.content_type.startswith("image/")


class DeletedOrder(BoardSizeColumns, Base):
    """An order moved to Trash. Kept separate so the active orders table stays unchanged."""

    __tablename__ = "deleted_orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    original_order_id: Mapped[int] = mapped_column(Integer, index=True)
    order_date: Mapped[date] = mapped_column(Date, index=True)
    customer_name: Mapped[str] = mapped_column(String(200), index=True)
    product_name: Mapped[str] = mapped_column(String(150), default="")
    order_code: Mapped[str] = mapped_column(String(100), default="")
    product_size: Mapped[str] = mapped_column(String(100), default="")
    width_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    price: Mapped[float] = mapped_column(Float, default=0)
    uv: Mapped[bool] = mapped_column(Boolean, default=False)
    order_type: Mapped[str] = mapped_column(String(20), default="new")
    adjustment_kind: Mapped[str] = mapped_column(String(40), default="")
    priority: Mapped[str] = mapped_column(String(10), default="medium")
    color: Mapped[str] = mapped_column(String(10), default="")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    eta: Mapped[date | None] = mapped_column(Date, nullable=True)
    details: Mapped[str] = mapped_column(Text, default="")
    finished: Mapped[bool] = mapped_column(Boolean, default=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(50), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    deleted_by: Mapped[str] = mapped_column(String(50), default="")
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    attachment_metadata: Mapped[list[dict] | None] = mapped_column(JSON, nullable=True)


class PendingObjectDeletion(Base):
    __tablename__ = "pending_object_deletions"

    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
