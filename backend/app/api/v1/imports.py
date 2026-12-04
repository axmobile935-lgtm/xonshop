from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.core.deps import get_current_user
from app.models import Order, OrderItem, User
from app.models.imports import ImportBrand, ImportModel
from app.schemas.imports import ImportBrandOut, ImportModelOut
from app.schemas.order import ImportOrderCreate, OrderOut
from app.services.notify import admin_keyboard, order_text, send_admin_message

router = APIRouter(prefix="/import", tags=["import"])


def model_out(m: ImportModel) -> ImportModelOut:
    return ImportModelOut(
        id=m.id, name=m.name, image_url=m.image_url, colors=m.colors, storages=m.storages,
        min_price=min(s["price"] for s in m.storages),
    )


@router.get("/brands", response_model=list[ImportBrandOut])
async def brands(session: AsyncSession = Depends(get_session)):
    rows = (
        await session.scalars(
            select(ImportBrand).where(ImportBrand.is_active.is_(True)).order_by(ImportBrand.sort_order, ImportBrand.id)
        )
    ).all()
    return [
        ImportBrandOut(id=b.id, name=b.name, logo_url=b.logo_url, model_count=sum(1 for m in b.models if m.is_active))
        for b in rows
    ]


@router.get("/brands/{brand_id}/models", response_model=list[ImportModelOut])
async def models(
    brand_id: int,
    order: Literal["new", "old"] = Query("new", description="new: yangi modellar tepada, old: eskilari tepada"),
    session: AsyncSession = Depends(get_session),
):
    sort = ImportModel.sort_order.desc() if order == "new" else ImportModel.sort_order.asc()
    rows = (
        await session.scalars(
            select(ImportModel).where(ImportModel.brand_id == brand_id, ImportModel.is_active.is_(True)).order_by(sort, ImportModel.id)
        )
    ).all()
    return [model_out(m) for m in rows]


@router.post("/orders", response_model=OrderOut, status_code=201)
async def create_import_order(
    body: ImportOrderCreate,
    bg: BackgroundTasks,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    m = await session.get(ImportModel, body.model_id)
    if m is None or not m.is_active:
        raise HTTPException(404, "Model topilmadi")
    brand = await session.get(ImportBrand, m.brand_id)
    if body.color not in m.colors:
        raise HTTPException(422, "Bunday rang yo'q")
    st = next((s for s in m.storages if s["label"] == body.storage), None)
    if st is None:
        raise HTTPException(422, "Bunday xotira yo'q")

    price = Decimal(str(st["price"]))  # narx har doim serverdan olinadi
    order = Order(
        user_id=user.id, total=price, phone=body.phone, full_name=body.full_name,
        address=body.address, comment=body.comment,
        delivery_method=body.delivery_method, payment_method=body.payment_method,
        payment_status="awaiting" if body.payment_method == "card" else "cash",
        order_type="import", passport=body.passport,
        items=[
            OrderItem(
                variant_id=None,
                product_name=m.name if m.name.lower().startswith(brand.name.lower()) else f"{brand.name} {m.name}",
                variant_label=f"{body.color} · {body.storage}", unit_price=price, quantity=1,
            )
        ],
    )
    session.add(order)
    if not user.phone:
        user.phone = body.phone
    await session.commit()
    await session.refresh(order)

    if body.payment_method == "cash":
        bg.add_task(send_admin_message, order_text(order, user, title="🌍 Xorijdan buyurtma"),
                    admin_keyboard(order, user, cash=True))
    return order
