from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_session
from app.models import Brand, Category, Product, ProductVariant
from app.schemas.product import (
    BrandOut,
    CategoryChildOut,
    CategoryOut,
    ProductList,
    ProductOut,
    VariantOut,
)

router = APIRouter(tags=["catalog"])


def to_out(p: Product) -> ProductOut:
    variants = [
        VariantOut(
            id=v.id, sku=v.sku, color=v.color, model=v.model, size=v.size, stock=v.stock,
            price=float(v.price_override if v.price_override is not None else p.price),
        )
        for v in p.variants
    ]
    return ProductOut(
        id=p.id, sku=p.sku, name=p.name, description=p.description,
        price=float(p.price),
        old_price=float(p.old_price) if p.old_price is not None else None,
        is_new=p.is_new,
        in_stock=any(v.stock > 0 for v in p.variants),
        brand=BrandOut.model_validate(p.brand) if p.brand else None,
        category=CategoryChildOut.model_validate(p.category),
        images=[i.url for i in p.images],
        variants=variants,
    )


@router.get("/categories", response_model=list[CategoryOut])
async def list_categories(session: AsyncSession = Depends(get_session)):
    """PC / Mobile / Camera va ularning sub-kategoriyalari."""
    q = (
        select(Category)
        .where(Category.parent_id.is_(None), Category.is_active.is_(True))
        .options(selectinload(Category.children))
        .order_by(Category.sort_order, Category.id)
    )
    rows = (await session.scalars(q)).all()
    return [
        CategoryOut(id=c.id, name=c.name, slug=c.slug,
                    children=[CategoryChildOut.model_validate(ch) for ch in c.children if ch.is_active])
        for c in rows
    ]


@router.get("/brands", response_model=list[BrandOut])
async def list_brands(session: AsyncSession = Depends(get_session)):
    return (await session.scalars(select(Brand).order_by(Brand.name))).all()


@router.get("/products", response_model=ProductList)
async def list_products(
    q: str | None = Query(None, description="Nom yoki SKU bo'yicha qidiruv"),
    category: str | None = Query(None, description="Kategoriya slug: pc, mobile-giloflar ..."),
    brand: list[str] = Query(default=[], description="Brend slug (bir nechta bo'lishi mumkin)"),
    is_new: bool | None = None,
    in_stock: bool | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    sort: Literal["new", "price_asc", "price_desc"] = "new",
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    conds = [Product.is_active.is_(True)]

    if q and q.strip():
        like = f"%{q.strip()}%"
        conds.append(or_(Product.name.ilike(like), Product.sku.ilike(like)))

    if category:
        ids = (
            await session.scalars(
                select(Category.id).where(
                    or_(Category.slug == category, Category.parent.has(Category.slug == category))
                )
            )
        ).all()  # kategoriyaning o'zi + (ota bo'lsa) barcha bolalari
        if not ids:
            return ProductList(items=[], total=0, limit=limit, offset=offset)
        conds.append(Product.category_id.in_(ids))

    if brand:
        conds.append(Product.brand.has(Brand.slug.in_(brand)))
    if is_new is not None:
        conds.append(Product.is_new.is_(is_new))
    if in_stock:
        conds.append(Product.variants.any(ProductVariant.stock > 0))
    if min_price is not None:
        conds.append(Product.price >= min_price)
    if max_price is not None:
        conds.append(Product.price <= max_price)

    order = {
        "new": (Product.is_new.desc(), Product.id.desc()),
        "price_asc": (Product.price.asc(), Product.id.asc()),
        "price_desc": (Product.price.desc(), Product.id.asc()),
    }[sort]

    total = await session.scalar(select(func.count(Product.id)).where(*conds))
    rows = (
        await session.scalars(
            select(Product).where(*conds).order_by(*order).limit(limit).offset(offset)
        )
    ).unique().all()

    return ProductList(items=[to_out(p) for p in rows], total=total or 0, limit=limit, offset=offset)


@router.get("/products/{product_id}", response_model=ProductOut)
async def get_product(product_id: int, session: AsyncSession = Depends(get_session)):
    p = (
        await session.scalars(select(Product).where(Product.id == product_id))
    ).unique().one_or_none()
    if p is None or not p.is_active:
        raise HTTPException(404, "Mahsulot topilmadi")
    return to_out(p)
