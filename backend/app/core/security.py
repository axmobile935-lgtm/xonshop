import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl


class InitDataError(Exception):
    pass


def validate_init_data(init_data: str, bot_token: str, max_age: int = 86400) -> dict:
    """Telegram Mini App initData imzosini tekshiradi va foydalanuvchi ma'lumotini qaytaradi."""
    if not init_data:
        raise InitDataError("initData bo'sh")

    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise InitDataError("hash topilmadi")

    check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        raise InitDataError("imzo noto'g'ri")

    try:
        auth_date = int(pairs.get("auth_date", "0"))
    except ValueError:
        raise InitDataError("auth_date noto'g'ri")
    if time.time() - auth_date > max_age:
        raise InitDataError("initData eskirgan, ilovani qayta oching")

    try:
        user = json.loads(pairs.get("user", "null"))
    except json.JSONDecodeError:
        raise InitDataError("user noto'g'ri")
    if not isinstance(user, dict) or "id" not in user:
        raise InitDataError("user topilmadi")
    return user
