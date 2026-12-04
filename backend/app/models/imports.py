from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class ImportBrand(Base):
    """Xorijdan buyurtma: telefon brendlari (Apple, Samsung, Xiaomi ...)."""

    __tablename__ = "import_brands"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    logo_url: Mapped[str | None] = mapped_column(String(500))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    models: Mapped[list["ImportModel"]] = relationship(
        back_populates="brand", cascade="all, delete-orphan", lazy="selectin",
        order_by="ImportModel.sort_order",
    )


class ImportModel(Base):
    __tablename__ = "import_models"

    id: Mapped[int] = mapped_column(primary_key=True)
    brand_id: Mapped[int] = mapped_column(ForeignKey("import_brands.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(150))
    image_url: Mapped[str | None] = mapped_column(String(500))
    colors: Mapped[list] = mapped_column(JSON, default=list)  # ["Black", "Blue"]
    storages: Mapped[list] = mapped_column(JSON, default=list)  # [{"label": "256GB", "price": 5200000}]
    sort_order: Mapped[int] = mapped_column(Integer, default=0)  # kattaroq = yangiroq model
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    brand: Mapped[ImportBrand] = relationship(back_populates="models")
