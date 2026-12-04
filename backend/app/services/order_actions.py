"""Buyurtma ustida admin amallari (botdagi tugmalar va admin panel uchun umumiy)."""
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Order, OrderStatus, ProductVariant


class OrderActionError(Exception):
    pass


async def cancel_and_restock(session: AsyncSession, order: Order) -> None:
    if order.status == OrderStatus.CANCELLED:
        raise OrderActionError("Buyurtma allaqachon bekor qilingan")
    for it in order.items:
        if it.variant_id:
            v = await session.get(ProductVariant, it.variant_id)
            if v:
                v.stock += it.quantity
    order.status = OrderStatus.CANCELLED
    if order.payment_status != "confirmed":
        order.payment_status = "cancelled"


async def confirm_payment(session: AsyncSession, order: Order) -> None:
    if order.status == OrderStatus.CANCELLED:
        raise OrderActionError("Buyurtma bekor qilingan")
    if order.payment_method == "card":
        if order.payment_status == "confirmed":
            raise OrderActionError("To'lov allaqachon tasdiqlangan")
        order.payment_status = "confirmed"
    elif order.status != OrderStatus.NEW:
        raise OrderActionError("Buyurtma allaqachon tasdiqlangan")
    if order.status == OrderStatus.NEW:
        order.status = OrderStatus.CONFIRMED


async def reject_payment(session: AsyncSession, order: Order) -> None:
    if order.status == OrderStatus.CANCELLED:
        raise OrderActionError("Buyurtma bekor qilingan")
    if order.payment_status == "confirmed":
        raise OrderActionError("To'lov allaqachon tasdiqlangan")
    order.payment_status = "rejected"
