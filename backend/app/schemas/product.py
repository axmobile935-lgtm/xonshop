from pydantic import BaseModel, ConfigDict


class BrandOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    slug: str


class CategoryChildOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    slug: str


class CategoryOut(CategoryChildOut):
    children: list[CategoryChildOut] = []


class VariantOut(BaseModel):
    id: int
    sku: str
    color: str | None
    model: str | None
    size: str | None
    stock: int
    price: float


class ProductOut(BaseModel):
    id: int
    sku: str
    name: str
    description: str | None
    price: float
    old_price: float | None
    is_new: bool
    in_stock: bool
    brand: BrandOut | None
    category: CategoryChildOut
    images: list[str]
    variants: list[VariantOut]


class ProductList(BaseModel):
    items: list[ProductOut]
    total: int
    limit: int
    offset: int
