from pydantic import BaseModel, Field, field_validator

from app.models.order import OrderStatus
from app.schemas.order import OrderOut
from app.schemas.product import ProductOut


def _blank(v):
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


class VariantIn(BaseModel):
    color: str | None = None
    model: str | None = None
    size: str | None = None
    stock: int = Field(default=0, ge=0)
    price_override: float | None = Field(default=None, gt=0)

    _clean = field_validator("color", "model", "size", mode="before")(_blank)


class VariantUpdate(BaseModel):
    color: str | None = None
    model: str | None = None
    size: str | None = None
    stock: int | None = Field(default=None, ge=0)
    price_override: float | None = Field(default=None, gt=0)

    _clean = field_validator("color", "model", "size", mode="before")(_blank)


class ProductCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None
    price: float = Field(gt=0)
    old_price: float | None = Field(default=None, gt=0)
    is_new: bool = False
    is_active: bool = True
    brand: str | None = None
    category_slug: str
    image_url: str | None = None
    variants: list[VariantIn] = Field(min_length=1)

    _clean = field_validator("sku", "name", "description", "brand", "image_url", mode="before")(_blank)


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    price: float | None = Field(default=None, gt=0)
    old_price: float | None = Field(default=None, gt=0)
    is_new: bool | None = None
    is_active: bool | None = None
    brand: str | None = None
    category_slug: str | None = None
    image_url: str | None = None

    _clean = field_validator("name", "description", "brand", "image_url", mode="before")(_blank)


class OrderStatusIn(BaseModel):
    status: OrderStatus


class AdminOrderOut(OrderOut):
    customer_name: str
    customer_username: str | None
    customer_telegram_id: int
    passport: str | None = None


class AdminProductOut(ProductOut):
    is_active: bool


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    parent_slug: str | None = None

    _clean = field_validator("name", mode="before")(_blank)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    is_active: bool | None = None
    sort_order: int | None = None

    _clean = field_validator("name", mode="before")(_blank)


class AdminCategoryLeaf(BaseModel):
    id: int
    name: str
    slug: str
    is_active: bool
    sort_order: int
    product_count: int


class AdminCategoryOut(AdminCategoryLeaf):
    children: list[AdminCategoryLeaf] = []
