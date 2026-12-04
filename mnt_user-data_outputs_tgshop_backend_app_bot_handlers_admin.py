"""Adminga kelgan buyurtma/chek xabaridagi tugmalar."""
from aiogram import F, Router
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup

from app.core.config import settings
from app.core.database import async_session
from app.models import Order, User
from app.services.notify import contact_url
from app.services.order_actions import OrderActionError, cancel_and_restock, confirm_payment, reject_payment

router = Router()

ACTIONS = {
    "pay_ok": (confirm_payment, "✅ TASDIQLANDI", "✅ Buyurtma #{id}: to'lov tasdiqlandi. Buyurtmangiz tayyorlanmoqda."),
    "pay_no": (reject_payment, "❌ PUL TUSHMADI",
               "❌ Buyurtma #{id}: to'lov tasdiqlanmadi. Chekni qayta yuboring (Profil → Buyurtmalarim) yoki biz bilan bog'laning."),
    "pay_cancel": (cancel_and_restock, "🚫 BEKOR QILINDI", "🚫 Buyurtma #{id} bekor qilindi."),
}


@router.callback_query(F.data.regexp(r"^(pay_ok|pay_no|pay_cancel):\d+$"))
async def order_action(cb: CallbackQuery) -> None:
    if cb.from_user.id not in settings.admin_ids:
        await cb.answer("Ruxsat yo'q", show_alert=True)
        return

    action, oid = cb.data.split(":")
    func, label, user_msg = ACTIONS[action]

    async with async_session() as session:
        order = await session.get(Order, int(oid))
        if order is None:
            await cb.answer("Buyurtma topilmadi", show_alert=True)
            return
        user = await session.get(User, order.user_id)
        try:
            await func(session, order)
        except OrderActionError as e:
            await cb.answer(str(e), show_alert=True)
            return
        await session.commit()

    try:  # mijozga xabar
        await cb.bot.send_message(user.telegram_id, user_msg.format(id=order.id))
    except Exception:
        pass

    # admin xabarini yangilash: faqat "bog'lanish" tugmasi qoladi
    base = (cb.message.caption or cb.message.text or "").split("\n\n➡️")[0]
    text = f"{base}\n\n➡️ {label}"
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="💬 Mijoz bilan bog'lanish", url=contact_url(user))]]
    )
    if cb.message.photo:
        await cb.message.edit_caption(caption=text[:1024], reply_markup=kb)
    else:
        await cb.message.edit_text(text, reply_markup=kb)
    await cb.answer("Bajarildi")
