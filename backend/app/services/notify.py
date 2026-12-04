import json
import logging
import os

import aiohttp

from app.core.config import settings

log = logging.getLogger(__name__)

STATUS_TEXT = {
    "new": "Yangi",
    "confirmed": "Tasdiqlandi ✅",
    "shipped": "Yo'lda 🚚",
    "delivered": "Yetkazildi 🎉",
    "cancelled": "Bekor qilindi ❌",
}
DELIVERY_TEXT = {"pickup": "O'zim olib ketaman", "bts": "BTS", "uzpost": "UzPost"}
PAYMENT_TEXT = {"card": "Karta orqali", "cash": "Naqd (olib ketishda)"}


def money(n) -> str:
    return f"{int(n):,}".replace(",", " ") + " so'm"


async def _call(method: str, *, json_data: dict | None = None, form: aiohttp.FormData | None = None) -> None:
    """Telegram Bot API ga so'rov. Xato bo'lsa, buyurtmaga halaqit bermaydi (token loglanmaydi)."""
    if not settings.BOT_TOKEN:
        return
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as s:
            r = await s.post(f"https://api.telegram.org/bot{settings.BOT_TOKEN}/{method}", json=json_data, data=form)
            if r.status != 200:
                log.warning("Telegram %s: HTTP %s", method, r.status)
    except Exception as e:
        log.warning("Telegram %s yuborilmadi: %s", method, type(e).__name__)


async def send_message(chat_id: int, text: str) -> None:
    await _call("sendMessage", json_data={"chat_id": chat_id, "text": text})


async def notify_admins(text: str) -> None:
    for cid in settings.admin_ids:
        await send_message(cid, text)


async def send_admin_message(text: str, markup: dict | None = None) -> None:
    for cid in settings.admin_ids:
        data = {"chat_id": cid, "text": text[:4000]}
        if markup:
            data["reply_markup"] = markup
        await _call("sendMessage", json_data=data)


async def send_admin_photo(path: str, caption: str, markup: dict | None = None) -> None:
    try:
        with open(path, "rb") as f:
            data = f.read()
    except OSError:
        log.warning("Chek fayli o'qilmadi")
        return
    for cid in settings.admin_ids:
        form = aiohttp.FormData()
        form.add_field("chat_id", str(cid))
        form.add_field("caption", caption[:1000])
        if markup:
            form.add_field("reply_markup", json.dumps(markup))
        form.add_field("photo", data, filename=os.path.basename(path), content_type="application/octet-stream")
        await _call("sendPhoto", form=form)


def contact_url(user) -> str:
    return f"https://t.me/{user.username}" if user.username else f"tg://user?id={user.telegram_id}"


def admin_keyboard(order, user, cash: bool = False) -> dict:
    first = (
        [{"text": "✅ Buyurtmani tasdiqlash", "callback_data": f"pay_ok:{order.id}"}]
        if cash
        else [
            {"text": "✅ To'lovni tasdiqlash", "callback_data": f"pay_ok:{order.id}"},
            {"text": "❌ Pul tushmadi", "callback_data": f"pay_no:{order.id}"},
        ]
    )
    return {
        "inline_keyboard": [
            first,
            [
                {"text": "🚫 Bekor qilish", "callback_data": f"pay_cancel:{order.id}"},
                {"text": "💬 Mijoz bilan bog'lanish", "url": contact_url(user)},
            ],
        ]
    }


def order_text(order, user, title: str = "🛒 Yangi buyurtma") -> str:
    tg_name = " ".join(x for x in (user.first_name, user.last_name) if x) or "Noma'lum"
    lines = [f"{title} #{order.id}", f"👤 {order.full_name or tg_name}"]
    if user.username:
        lines.append(f"✈️ @{user.username}")
    lines.append(f"📞 {order.phone}")
    if getattr(order, "passport", None):
        lines.append(f"🛂 Pasport: {order.passport}")
    lines.append(f"🚚 {DELIVERY_TEXT.get(order.delivery_method, '—')}")
    lines.append(f"💳 {PAYMENT_TEXT.get(order.payment_method, '—')}")
    if order.address:
        lines.append(f"📍 {order.address}")
    if order.comment:
        lines.append(f"💬 {order.comment}")
    lines.append("")
    for i in order.items[:8]:
        lines.append(f"• {i.product_name} ({i.variant_label}) × {i.quantity}")
    if len(order.items) > 8:
        lines.append(f"… va yana {len(order.items) - 8} ta")
    lines.append("")
    lines.append(f"Jami: {money(order.total)}")
    return "\n".join(lines)
