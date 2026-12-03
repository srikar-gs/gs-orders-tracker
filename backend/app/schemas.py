from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .config import today_local

OrderType = Literal["new", "adjustment"]
Priority = Literal["low", "medium", "high"]
Color = Literal["1 Col", "2 Col", "4 Col", ""]
AdjustmentKind = Literal["", "reprint", "modification"]
CustomerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
ProfileName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
BoardUnit = Literal["cm", "in"]
BoardDimension = Annotated[Decimal, Field(gt=0, allow_inf_nan=False)]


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
    product_name: str = Field("", max_length=150)
    order_code: str = Field("", max_length=100)
    product_size: str = Field("", max_length=100)
    width_cm: float | None = Field(None, gt=0, le=100000)
    height_cm: float | None = Field(None, gt=0, le=100000)
    uv: bool = False
    order_type: OrderType = "new"
    adjustment_kind: AdjustmentKind = ""
    priority: Priority = "medium"
    color: Color = ""
    quantity: int = Field(1, ge=1)
    eta: date | None = None
    details: str = ""

    @model_validator(mode="after")
    def dimensions_together(self):
        if (self.width_cm is None) != (self.height_cm is None):
            raise ValueError("Width and height must both be provided in centimetres.")
        if self.width_cm is not None:
            self.product_size = f"{self.width_cm:g} × {self.height_cm:g} CM"
        validate_board_size(self.board_width, self.board_height, self.board_unit)
        if self.board_width is None:
            self.board_unit = None
        return self

    @field_validator("customer_name")
    @classmethod
    def normalize_customer(cls, v: str) -> str:
        return to_title_case(v)

    @field_validator("product_name")
    @classmethod
    def normalize_product(cls, v: str) -> str:
        return to_title_case(v)


class OrderUpdate(BoardSizeFields):
    """Every field optional: send only what changed. eta=null clears the ETA."""

    order_date: date | None = None
    customer_name: CustomerName | None = None
    product_name: str | None = Field(None, max_length=150)
    order_code: str | None = Field(None, max_length=100)
    product_size: str | None = Field(None, max_length=100)
    width_cm: float | None = Field(None, gt=0, le=100000)
    height_cm: float | None = Field(None, gt=0, le=100000)
    uv: bool | None = None
    order_type: OrderType | None = None
    adjustment_kind: AdjustmentKind | None = None
    priority: Priority | None = None
    color: Color | None = None
    quantity: int | None = Field(None, ge=1)
    eta: date | None = None
    details: str | None = None
    finished: bool | None = None

    @field_validator("customer_name")
    @classmethod
    def normalize_customer(cls, v: str | None) -> str | None:
        return to_title_case(v) if v is not None else None

    @field_validator("product_name")
    @classmethod
    def normalize_product(cls, v: str | None) -> str | None:
        return to_title_case(v) if v is not None else None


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
    product_name: str
    order_code: str
    product_size: str
    width_cm: float | None
    height_cm: float | None
    uv: bool
    order_type: OrderType
    adjustment_kind: AdjustmentKind
    priority: Priority
    color: Color
    quantity: int
    eta: date | None
    details: str
    finished: bool
    finished_at: datetime | None
    created_by: str
    created_at: datetime
    updated_at: datetime
    attachments: list[AttachmentOut] = []


class BulkOrderCreate(BaseModel):
    orders: list[OrderCreate] = Field(min_length=1, max_length=50)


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
    due_today: int
    overdue: int
