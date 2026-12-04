"""Botni ishga tushirish (polling rejimi, sinov uchun).

    python -m app.bot.run
"""
import asyncio
import logging

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode

from app.bot.handlers import admin, start
from app.core.config import settings


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if not settings.BOT_TOKEN:
        raise SystemExit("BOT_TOKEN .env faylida topilmadi.")

    bot = Bot(token=settings.BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher()
    dp.include_router(start.router)
    dp.include_router(admin.router)

    me = await bot.get_me()
    print(f"Bot ishga tushdi: @{me.username}  (to'xtatish: Ctrl+C)")
    await bot.delete_webhook(drop_pending_updates=True)
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
