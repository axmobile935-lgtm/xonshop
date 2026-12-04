import uuid
from decimal import Decimal
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.config import settings
from app.core.database import get_session
from app.core.deps import get_current_user
from app.models import Order, OrderItem, OrderStatus, ProductVariant, User
from app.schemas.order import MeOut, OrderCreate, OrderOut
from app.services.notify import admin_keyboard, order_text, send_admin_message, send_admin_photo

router = APIRouter(tags=["orders"])

RECEIPTS_DIR = Path(__file__).resolve().parents[3] / "uploads" / "receipts"
RECEIPTS_DIR.mkdir(parents=True, exist_ok=True)
MAX_RECEIPT = 10 * 1024 * 1024


def label(v: ProductVariant) -> str:
    return " · ".join(x for x in (v.color, v.model, v.size) if x) or "Standart"


def sniff_image(b: bytes) -> str | None:
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    return None


@router.get("/me", response_model=MeOut)
async def me(user: User = Depends(get_current_user)):
    return user


@router.get("/payment-info")
async def payment_info(user: User = Depends(get_current_user)):
    return {"card": settings.PAYMENT_CARD, "owner": settings.PAYMENT_CARD_OWNER}


@router.post("/orders", response_model=OrderOut, status_code=201)
async def create_order(
    body: OrderCreate,
    bg: BackgroundTasks,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    wanted: dict[int, int] = {}
    for it in body.items:
        wanted[it.variant_id] = wanted.get(it.variant_id, 0) + it.quantity

    rows = (
        await session.scalars(
            select(ProductVariant)
            .options(joinedload(ProductVariant.product, innerjoin=True))
            .where(ProductVariant.id.in_(list(wanted)))
            .with_for_update(of=ProductVariant)
        )
    ).unique().all()
    by_id = {v.id: v for v in rows}

    items: list[OrderItem] = []
    total = Decimal(0)
    for vid, qty in wanted.items():
        v = by_id.get(vid)
        if v is None or not v.product.is_active:
            raise HTTPException(404, "Mahsulot topilmadi, savatni yangilang")
        if v.stock < qty:
            left = f"{v.stock} ta qolgan" if v.stock > 0 else "qolmagan"
            raise HTTPException(409, f"{v.product.name} ({label(v)}): {left}")
        price = v.price_override if v.price_override is not None else v.product.price
        v.stock -= qty
        total += price * qty
        items.append(
            OrderItem(variant_id=v.id, product_name=v.product.name, variant_label=label(v),
                      unit_price=price, quantity=qty)
        )

    order = Order(
        user_id=user.id, total=total, phone=body.phone, full_name=body.full_name,
        address=body.address, comment=body.comment,
        delivery_method=body.delivery_method, payment_method=body.payment_method,
        payment_status="awaiting" if body.payment_method == "card" else "cash",
        order_type="stock", items=items,
    )
    session.add(order)
    if not user.phone:
        user.phone = body.phone
    await session.commit()
    await session.refresh(order)

    if body.payment_method == "cash":  # naqd: chek yo'q, adminga darrov xabar
        bg.add_task(send_admin_message, order_text(order, user), admin_keyboard(order, user, cash=True))
    return order


@router.post("/orders/{order_id}/receipt", response_model=OrderOut)
async def upload_receipt(
    order_id: int,
    bg: BackgroundTasks,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    order = await session.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(404, "Buyurtma topilmadi")
    if order.payment_method != "card":
        raise HTTPException(409, "Bu buyurtma uchun chek kerak emas")
    if order.status == OrderStatus.CANCELLED:
        raise HTTPException(409, "Buyurtma bekor qilingan")
    if order.payment_status == "confirmed":
        raise HTTPException(409, "To'lov allaqachon tasdiqlangan")

    data = await file.read(MAX_RECEIPT + 1)
    if len(data) > MAX_RECEIPT:
        raise HTTPException(413, "Rasm hajmi 10 MB dan oshmasin")
    ext = sniff_image(data)
    if ext is None:
        raise HTTPException(400, "Faqat rasm yuklang (JPG, PNG yoki WEBP)")

    path = RECEIPTS_DIR / f"{order.id}_{uuid.uuid4().hex}.{ext}"
    path.write_bytes(data)
    order.receipt_path = str(path)
    order.payment_status = "receipt_sent"
    await session.commit()
    await session.refresh(order)

    bg.add_task(
        send_admin_photo, str(path),
        order_text(order, user, title="🧾 Yangi chek · xorijdan buyurtma" if order.order_type == "import" else "🧾 Yangi chek · buyurtma"),
        admin_keyboard(order, user),
    )
    return order


@router.get("/orders", response_model=list[OrderOut])
async def my_orders(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    q = select(Order).where(Order.user_id == user.id).order_by(Order.id.desc()).limit(50)
    return (await session.scalars(q)).all()
