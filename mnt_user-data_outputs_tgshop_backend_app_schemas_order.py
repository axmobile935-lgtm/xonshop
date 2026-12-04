import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.order import OrderStatus


class OrderItemIn(BaseModel):
    variant_id: int
    quantity: int = Field(ge=1, le=99)


class OrderCreate(BaseModel):
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)
    phone: str
    full_name: str = Field(min_length=2, max_length=200)
    delivery_method: Literal["pickup", "bts", "uzpost"]
    payment_method: Literal["card", "cash"]
    address: str | None = Field(default=None, max_length=500)
    comment: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def check_rules(self):
        if self.delivery_method != "pickup" and not (self.address and self.address.strip()):
            raise ValueError("Yetkazish manzilini kiriting")
        if self.payment_method == "cash" and self.delivery_method != "pickup":
            raise ValueError("Naqd to'lov faqat olib ketishda mumkin")
        return self

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        v = re.sub(r"[\s\-()]", "", v)
        if not re.fullmatch(r"\+?\d{9,15}", v):
            raise ValueError("Telefon raqam noto'g'ri")
        return v


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    product_name: str
    variant_label: str | None
    unit_price: float
    quantity: int


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    status: OrderStatus
    total: float
    phone: str
    address: str | None
    comment: str | None
    full_name: str | None = None
    delivery_method: str | None = None
    payment_method: str | None = None
    payment_status: str | None = None
    has_receipt: bool = False
    created_at: datetime
    items: list[OrderItemOut]


class MeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    telegram_id: int
    first_name: str | None
    username: str | None
    phone: str | None
    is_admin: bool
