import re

from aiogram import F, Router
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    WebAppInfo,
)
from sqlalchemy import select

from app.core.config import settings
from app.core.database import async_session
from app.models import User

router = Router()


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 9:  # 901234567 -> 998901234567
        digits = "998" + digits
    return "+" + digits


async def save_user(message: Message) -> str | None:
    """Foydalanuvchini yaratadi/yangilaydi, uning telefonini (bo'lsa) qaytaradi."""
    tg = message.from_user
    async with async_session() as session:
        user = await session.scalar(select(User).where(User.telegram_id == tg.id))
        if user is None:
            user = User(telegram_id=tg.id)
            session.add(user)
        user.username = tg.username
        user.first_name = tg.first_name
        user.last_name = tg.last_name
        await session.commit()
        return user.phone


async def save_phone(telegram_id: int, phone: str) -> None:
    async with async_session() as session:
        user = await session.scalar(select(User).where(User.telegram_id == telegram_id))
        if user is None:
            user = User(telegram_id=telegram_id)
            session.add(user)
        user.phone = phone
        await session.commit()


def shop_markup() -> InlineKeyboardMarkup | None:
    if not settings.WEBAPP_URL.startswith("https://"):
        return None
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="🛍 Do'konni ochish", web_app=WebAppInfo(url=settings.WEBAPP_URL))]]
    )


PHONE_KB = ReplyKeyboardMarkup(
    keyboard=[[KeyboardButton(text="📱 Raqamni ulashish", request_contact=True)]],
    resize_keyboard=True,
    one_time_keyboard=True,
)


@router.message(CommandStart())
async def cmd_start(message: Message) -> None:
    phone = await save_user(message)
    name = message.from_user.first_name or "mijoz"
    kb = shop_markup()
    if kb:
        await message.answer(
            f"Salom, {name}! 👋\nElektronika va aksessuarlar do'koniga xush kelibsiz.", reply_markup=kb
        )
    else:
        await message.answer(f"Salom, {name}! 👋\nBot ishlayapti. Do'kon (Mini App) hali ulanmagan.")

    if not phone:
        await message.answer(
            "Buyurtmalaringiz tezroq rasmiylashishi uchun telefon raqamingizni ulashing 👇",
            reply_markup=PHONE_KB,
        )


@router.message(F.contact)
async def got_contact(message: Message) -> None:
    contact = message.contact
    if contact.user_id != message.from_user.id:  # boshqa odamning kontaktini yuborib bo'lmaydi
        await message.answer("Iltimos, o'zingizning raqamingizni ulashing: pastdagi tugmani bosing.", reply_markup=PHONE_KB)
        return
    await save_phone(message.from_user.id, normalize_phone(contact.phone_number))
    await message.answer("Rahmat! Raqamingiz saqlandi ✅", reply_markup=ReplyKeyboardRemove())
    kb = shop_markup()
    if kb:
        await message.answer("Endi do'konni ochishingiz mumkin:", reply_markup=kb)
