from datetime import date, datetime
from decimal import Decimal
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .config import today_local

OrderType = Literal["new", "adjustment"]
OrderStatus = Literal["pending", "working", "hold", "done"]
Priority = Literal["low", "medium", "high"]
Color = Literal["1 Col", "2 Col", "4 Col", ""]
AdjustmentKind = Literal["", "reprint", "modification"]
CustomerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
ProfileName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
ContactName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
UsefulTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
BoardUnit = Literal["cm", "in"]
BoardDimension = Annotated[Decimal, Field(gt=0, allow_inf_nan=False)]

GS_CODE_PATTERN = re.compile(r"^[A-Za-z0-9 _-]+$")


def validate_board_size(width: Decimal | None, height: Decimal | None, unit: BoardUnit | None) -> None:
    if (width is None) != (height is None):
        raise ValueError("Enter both board width and board height, or leave both blank.")
    if width is not None and unit is None:
        raise ValueError("Choose cm or in for the board size.")


class BoardSizeFields(BaseModel):
    board_width: BoardDimension | None = None
    board_height: BoardDimension | None = None
    board_unit: BoardUnit | None = None


def to_title_case(value: str) -> str:
    """Collapse extra whitespace and convert words to Title Case (preserving non-ASCII scripts)."""
    words = value.split()
    return " ".join(w[:1].upper() + w[1:].lower() if w else "" for w in words)


def normalize_whitespace(value: str) -> str:
    """Trim and collapse internal runs of whitespace while preserving letter casing."""
    return " ".join(value.split())


def normalize_name_list(values: list[str] | None) -> list[str]:
    """Trim names and deduplicate case-insensitively while preserving order."""
    if not values:
        return []
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in values:
        name = normalize_whitespace(str(raw))
        if not name:
            continue
        key = name.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(name)
    return cleaned


def validate_gs_code(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        return ""
    if not GS_CODE_PATTERN.fullmatch(cleaned) or not any(ch.isalnum() for ch in cleaned):
        raise ValueError("GS Code must be alphanumeric (letters and numbers, optional - or _).")
    return cleaned


class ProfileIn(BaseModel):
    name: ProfileName

    @field_validator("name")
    @classmethod
    def normalize(cls, v: str) -> str:
        return to_title_case(v)


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class LoginIn(BaseModel):
    username: ProfileName


class LoginOut(BaseModel):
    token: str
    username: str


class OrderCreate(BoardSizeFields):
    order_date: date = Field(default_factory=today_local)
    customer_name: CustomerName
    brand: str = Field("", max_length=150)
    product_name: str = Field("", max_length=150)
    order_code: str = Field("", max_length=100)
    product_size: str = Field("", max_length=100)
    width_cm: float | None = Field(None, gt=0, le=100000)
    height_cm: float | None = Field(None, gt=0, le=100000)
    product_unit: BoardUnit | None = None
    uv: bool = False
    order_type: OrderType = "new"
    adjustment_kind: AdjustmentKind = ""
    priority: Priority = "medium"
    color: Color = ""
    quantity: int = Field(1, ge=1)
    eta: date | None = None
    prices_address_logos: str = ""
    details: str = ""
    gs_code: str = Field("", max_length=100)
    status: OrderStatus = "pending"
    assigned_to: list[str] = Field(default_factory=list)
    working_notes: str = ""
    hold_reason: str = ""
    delivery_date: date | None = None
    delivered_by: list[str] = Field(default_factory=list)
    delivery_notes: str = ""

    @model_validator(mode="after")
    def dimensions_together(self):
        if (self.width_cm is None) != (self.height_cm is None):
            raise ValueError("Width and height must both be provided.")
        if self.width_cm is not None:
            unit = self.product_unit or "cm"
            self.product_unit = unit
            self.product_size = f"{self.width_cm:g} × {self.height_cm:g} {unit}"
        else:
            self.product_unit = None
        validate_board_size(self.board_width, self.board_height, self.board_unit)
        if self.board_width is None:
            self.board_unit = None
        if self.status == "working" and not self.assigned_to:
            raise ValueError("Select at least one person working on this order.")
        return self

    @field_validator("customer_name")
    @classmethod
    def normalize_customer(cls, v: str) -> str:
        return to_title_case(v)

    @field_validator("brand")
    @classmethod
    def normalize_brand(cls, v: str) -> str:
        return normalize_whitespace(v)

    @field_validator("product_name")
    @classmethod
    def normalize_product(cls, v: str) -> str:
        return to_title_case(v)

    @field_validator("gs_code")
    @classmethod
    def normalize_gs_code(cls, v: str) -> str:
        return validate_gs_code(v)

    @field_validator("assigned_to", "delivered_by")
    @classmethod
    def normalize_people(cls, v: list[str]) -> list[str]:
        return normalize_name_list(v)


class OrderUpdate(BoardSizeFields):
    """Every field optional: send only what changed. eta=null clears the ETA."""

    order_date: date | None = None
    customer_name: CustomerName | None = None
    brand: str | None = Field(None, max_length=150)
    product_name: str | None = Field(None, max_length=150)
    order_code: str | None = Field(None, max_length=100)
    product_size: str | None = Field(None, max_length=100)
    width_cm: float | None = Field(None, gt=0, le=100000)
    height_cm: float | None = Field(None, gt=0, le=100000)
    product_unit: BoardUnit | None = None
    uv: bool | None = None
    order_type: OrderType | None = None
    adjustment_kind: AdjustmentKind | None = None
    priority: Priority | None = None
    color: Color | None = None
    quantity: int | None = Field(None, ge=1)
    eta: date | None = None
    prices_address_logos: str | None = None
    details: str | None = None
    gs_code: str | None = Field(None, max_length=100)
    status: OrderStatus | None = None
    assigned_to: list[str] | None = None
    working_notes: str | None = None
    hold_reason: str | None = None
    delivery_date: date | None = None
    delivered_by: list[str] | None = None
    delivery_notes: str | None = None
    finished: bool | None = None

    @field_validator("customer_name")
    @classmethod
    def normalize_customer(cls, v: str | None) -> str | None:
        return to_title_case(v) if v is not None else None

    @field_validator("brand")
    @classmethod
    def normalize_brand(cls, v: str | None) -> str | None:
        return normalize_whitespace(v) if v is not None else None

    @field_validator("product_name")
    @classmethod
    def normalize_product(cls, v: str | None) -> str | None:
        return to_title_case(v) if v is not None else None

    @field_validator("gs_code")
    @classmethod
    def normalize_gs_code(cls, v: str | None) -> str | None:
        return validate_gs_code(v) if v is not None else None

    @field_validator("assigned_to", "delivered_by")
    @classmethod
    def normalize_people(cls, v: list[str] | None) -> list[str] | None:
        return normalize_name_list(v) if v is not None else None


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    original_name: str
    content_type: str
    size: int
    is_image: bool
    url: str
    thumbnail_url: str


class OrderOut(BoardSizeFields):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_date: date
    customer_name: str
    brand: str = ""
    product_name: str
    order_code: str
    product_size: str
    width_cm: float | None
    height_cm: float | None
    product_unit: BoardUnit | None = None
    uv: bool
    order_type: OrderType
    adjustment_kind: AdjustmentKind
    priority: Priority
    color: Color
    quantity: int
    eta: date | None
    prices_address_logos: str = ""
    details: str
    gs_code: str = ""
    status: OrderStatus = "pending"
    assigned_to: list[str] = Field(default_factory=list)
    working_notes: str = ""
    hold_reason: str = ""
    delivery_date: date | None = None
    delivered_by: list[str] = Field(default_factory=list)
    delivery_notes: str = ""
    finished: bool
    finished_at: datetime | None
    created_by: str
    created_at: datetime
    updated_at: datetime
    attachments: list[AttachmentOut] = []

    @field_validator("assigned_to", "delivered_by", mode="before")
    @classmethod
    def coerce_list(cls, v) -> list[str]:
        return list(v) if isinstance(v, list) else []

    @field_validator("status", mode="before")
    @classmethod
    def coerce_status(cls, v) -> str:
        return v or "pending"


class BulkOrderCreate(BaseModel):
    orders: list[OrderCreate] = Field(min_length=1, max_length=50)


class BulkStatusUpdate(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=50)
    status: OrderStatus
    assigned_to: list[str] | None = None
    working_notes: str | None = None
    hold_reason: str | None = None
    delivery_date: date | None = None
    delivered_by: list[str] | None = None
    delivery_notes: str | None = None

    @field_validator("assigned_to", "delivered_by")
    @classmethod
    def normalize_people(cls, v: list[str] | None) -> list[str] | None:
        return normalize_name_list(v) if v is not None else None

    @model_validator(mode="after")
    def require_assignees_for_working(self):
        if self.status == "working" and not self.assigned_to:
            raise ValueError("Select at least one person working on this order.")
        return self


class BulkOrderIds(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=50)


class CleanupSelection(BaseModel):
    cutoff: date
    order_ids: list[int] = Field(min_length=1, max_length=50)


class TrashSelection(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=50)


class OrdersPage(BaseModel):
    """One page of orders, without changing the existing /orders response."""

    items: list[OrderOut]
    total: int
    page: int
    page_size: int


class DeletedOrderOut(OrderOut):
    original_order_id: int
    deleted_by: str
    deleted_at: datetime


class Stats(BaseModel):
    open_orders: int
    pending_orders: int = 0
    working_orders: int = 0
    hold_orders: int = 0
    due_today: int
    overdue: int


class ContactCreate(BaseModel):
    name: ContactName
    phone: str = Field("", max_length=50)
    email: str = Field("", max_length=200)
    address: str = ""
    notes: str = ""

    @field_validator("name")
    @classmethod
    def normalize_name(cls, v: str) -> str:
        return to_title_case(v)

    @field_validator("phone", "email")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class ContactUpdate(BaseModel):
    name: ContactName | None = None
    phone: str | None = Field(None, max_length=50)
    email: str | None = Field(None, max_length=200)
    address: str | None = None
    notes: str | None = None

    @field_validator("name")
    @classmethod
    def normalize_name(cls, v: str | None) -> str | None:
        return to_title_case(v) if v is not None else None

    @field_validator("phone", "email")
    @classmethod
    def strip_text(cls, v: str | None) -> str | None:
        return v.strip() if v is not None else None


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    phone: str
    email: str
    address: str
    notes: str
    created_by: str
    updated_by: str
    created_at: datetime
    updated_at: datetime


class UsefulInfoCreate(BaseModel):
    title: UsefulTitle
    content_html: str = ""

    @field_validator("title")
    @classmethod
    def normalize_title(cls, v: str) -> str:
        return normalize_whitespace(v)


class UsefulInfoUpdate(BaseModel):
    title: UsefulTitle | None = None
    content_html: str | None = None

    @field_validator("title")
    @classmethod
    def normalize_title(cls, v: str | None) -> str | None:
        return normalize_whitespace(v) if v is not None else None


class UsefulInfoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    content_html: str
    plain_text: str
    created_by: str
    updated_by: str
    created_at: datetime
    updated_at: datetime


class UsefulInfoPage(BaseModel):
    items: list[UsefulInfoOut]
    total: int
    page: int
    page_size: int
