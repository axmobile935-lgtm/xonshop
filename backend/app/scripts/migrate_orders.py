"""Mavjud bazadagi `orders` jadvaliga yangi ustunlarni qo'shadi (ma'lumotlar saqlanadi).

    python -m app.scripts.migrate_orders
"""
import asyncio

from sqlalchemy import inspect, text

import app.models  # noqa: F401
from app.core.database import Base, engine

NEW_COLUMNS = {
    "full_name": "VARCHAR(200)",
    "delivery_method": "VARCHAR(20)",
    "payment_method": "VARCHAR(20)",
    "payment_status": "VARCHAR(20)",
    "receipt_path": "VARCHAR(500)",
    "order_type": "VARCHAR(20)",
    "passport": "VARCHAR(20)",
}


async def main() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)  # yangi jadvallar (xorijdan katalog) yaratiladi
        cols = await conn.run_sync(lambda c: {x["name"] for x in inspect(c).get_columns("orders")})
        for name, typ in NEW_COLUMNS.items():
            if name in cols:
                print(f"  = {name} (bor)")
            else:
                await conn.execute(text(f"ALTER TABLE orders ADD COLUMN {name} {typ}"))
                print(f"  + {name} qo'shildi")
    await engine.dispose()
    print("Tayyor.")


if __name__ == "__main__":
    asyncio.run(main())
