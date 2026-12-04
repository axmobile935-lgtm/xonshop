from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_session
from app.core.security import InitDataError, validate_init_data
from app.models import User


async def get_current_user(
    authorization: str | None = Header(default=None),
    session: AsyncSession = Depends(get_session),
) -> User:
    """Authorization: tma <initData> sarlavhasidan foydalanuvchini aniqlaydi."""
    if not settings.BOT_TOKEN:
        raise HTTPException(503, "Server sozlanmagan: BOT_TOKEN yo'q")
    if not authorization or not authorization.startswith("tma "):
        raise HTTPException(401, "Avtorizatsiya kerak (Telegram ichida oching)")

    try:
        tg = validate_init_data(authorization[4:], settings.BOT_TOKEN)
    except InitDataError as e:
        raise HTTPException(401, str(e))

    user = await session.scalar(select(User).where(User.telegram_id == tg["id"]))
    if user is None:
        user = User(telegram_id=tg["id"])
        session.add(user)
    user.username = tg.get("username")
    user.first_name = tg.get("first_name")
    user.last_name = tg.get("last_name")
    user.is_admin = user.telegram_id in settings.admin_ids
    await session.commit()
    return user


async def get_admin_user(user: User = Depends(get_current_user)) -> User:
    if user.telegram_id not in settings.admin_ids:
        raise HTTPException(403, "Faqat admin uchun")
    return user
