from decimal import Decimal

from sqlalchemy import (
    Boolean,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin
from app.models.brand import Brand
from app.models.category import Category


class Product(Base, TimestampMixin):
    __tablename__ = "products"
    __table_args__ = (Index("ix_products_cat_active", "category_id", "is_active"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # artikul
    name: Mapped[str] = mapped_column(String(255), index=True)
    description: Mapped[str | None] = mapped_column(Text)
    price: Mapped[Decimal] = mapped_column(Numeric(14, 2))  # so'm
    old_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    is_new: Mapped[bool] = mapped_column(Boolean, default=False, index=True)  # "Yangi keldi"
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    brand_id: Mapped[int | None] = mapped_column(
        ForeignKey("brands.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )

    brand: Mapped[Brand | None] = relationship(lazy="joined")
    category: Mapped[Category] = relationship(lazy="joined")
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", lazy="selectin"
    )
    images: Mapped[list["ProductImage"]] = relationship(
        back_populates="product",
        cascade="all, delete-orphan",
        order_by="ProductImage.sort_order",
        lazy="selectin",
    )


class ProductVariant(Base):
    """Rang / model / o'lcham kombinatsiyasi va uning qoldig'i."""

    __tablename__ = "product_variants"
    __table_args__ = (
        UniqueConstraint("product_id", "color", "model", "size", name="uq_variant_combo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    sku: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    color: Mapped[str | None] = mapped_column(String(50))
    model: Mapped[str | None] = mapped_column(String(80))  # masalan: iPhone 15 Pro
    size: Mapped[str | None] = mapped_column(String(30))
    stock: Mapped[int] = mapped_column(Integer, default=0)  # qoldiq
    price_override: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))

    product: Mapped[Product] = relationship(back_populates="variants")

    @property
    def price(self) -> Decimal:
        return self.price_override if self.price_override is not None else self.product.price


class ProductImage(Base):
    __tablename__ = "product_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    url: Mapped[str] = mapped_column(String(500))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    product: Mapped[Product] = relationship(back_populates="images")
