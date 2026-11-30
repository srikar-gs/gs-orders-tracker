from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from .config import today_local

OrderType = Literal["new", "adjustment"]
CustomerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
ProfileName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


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


class OrderCreate(BaseModel):
    order_date: date = Field(default_factory=today_local)
    customer_name: CustomerName
    product_name: str = Field("", max_length=150)
    product_size: str = Field("", max_length=100)
    price: float = Field(0, ge=0)
    uv: bool = False
    order_type: OrderType = "new"
    quantity: int = Field(1, ge=1)
    eta: date | None = None
    details: str = ""

    @field_validator("customer_name")
    @classmethod
    def normalize_customer(cls, v: str) -> str:
        return to_title_case(v)

    @field_validator("product_name")
    @classmethod
    def normalize_product(cls, v: str) -> str:
        return to_title_case(v)


class OrderUpdate(BaseModel):
    """Every field optional: send only what changed. eta=null clears the ETA."""

    order_date: date | None = None
    customer_name: CustomerName | None = None
    product_name: str | None = Field(None, max_length=150)
    product_size: str | None = Field(None, max_length=100)
    price: float | None = Field(None, ge=0)
    uv: bool | None = None
    order_type: OrderType | None = None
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


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_date: date
    customer_name: str
    product_name: str
    product_size: str
    price: float
    uv: bool
    order_type: OrderType
    quantity: int
    eta: date | None
    details: str
    finished: bool
    finished_at: datetime | None
    created_by: str
    created_at: datetime
    updated_at: datetime


class OrdersPage(BaseModel):
    """One page of orders, without changing the existing /orders response."""

    items: list[OrderOut]
    total: int
    page: int
    page_size: int


class Stats(BaseModel):
    open_orders: int
    due_today: int
    overdue: int
