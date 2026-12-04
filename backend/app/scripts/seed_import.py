"""Xorijdan buyurtma katalogiga NAMUNA ma'lumotlar (narxlar va rasmlar vaqtincha, admin panelda o'zgartiriladi).

    python -m app.scripts.seed_import           # faqat bo'sh bo'lsa yuklaydi
    python -m app.scripts.seed_import --reset   # xorijdan katalogni tozalab qayta yuklaydi
"""
import asyncio
import sys
from urllib.parse import quote_plus

from sqlalchemy import delete, func, select

import app.models  # noqa: F401
from app.core.database import Base, async_session, engine
from app.models.imports import ImportBrand, ImportModel

M = 1_000_000


def S(*pairs):  # S("128GB", 4.5, "256GB", 5.2) -> narx million so'mda
    return [{"label": pairs[i], "price": int(pairs[i + 1] * M)} for i in range(0, len(pairs), 2)]


# brend: (logo rangi, [(model, ranglar, xotira/narx), ...])  ro'yxat eskidan yangiga qarab
DATA = {
    "Apple": [
        ("iPhone 15", ["Black", "Blue", "Pink"], S("128GB", 8.5, "256GB", 9.8)),
        ("iPhone 15 Pro", ["Natural Titanium", "Black Titanium"], S("128GB", 11.5, "256GB", 12.9, "512GB", 15.5)),
        ("iPhone 16", ["Black", "White", "Teal"], S("128GB", 9.8, "256GB", 11.2)),
        ("iPhone 16 Pro", ["Desert Titanium", "Black Titanium"], S("256GB", 13.9, "512GB", 16.5)),
        ("iPhone 16 Pro Max", ["Desert Titanium", "Natural Titanium"], S("256GB", 15.5, "512GB", 18.2, "1TB", 21.0)),
    ],
    "Samsung": [
        ("Galaxy S23", ["Black", "Green"], S("128GB", 6.2, "256GB", 7.0)),
        ("Galaxy S24", ["Onyx Black", "Marble Gray"], S("128GB", 7.8, "256GB", 8.6)),
        ("Galaxy S24 Ultra", ["Titanium Black", "Titanium Gray"], S("256GB", 12.5, "512GB", 14.0)),
        ("Galaxy S25", ["Navy", "Icy Blue"], S("128GB", 8.9, "256GB", 9.7)),
        ("Galaxy S25 Ultra", ["Titanium Black", "Titanium Silver"], S("256GB", 13.9, "512GB", 15.5)),
    ],
    "Xiaomi": [
        ("Xiaomi 14", ["Black", "White"], S("256GB", 6.5, "512GB", 7.4)),
        ("Xiaomi 14T Pro", ["Titan Black", "Titan Blue"], S("256GB", 6.9, "512GB", 7.8)),
        ("Xiaomi 15", ["Black", "White", "Green"], S("256GB", 7.9, "512GB", 8.9)),
        ("Xiaomi 15 Pro", ["Black", "Silver"], S("256GB", 9.5, "512GB", 10.6)),
        ("Xiaomi 15 Ultra", ["Black", "White"], S("512GB", 12.9, "1TB", 14.5)),
    ],
    "Honor": [
        ("Honor Magic6 Pro", ["Black", "Green"], S("256GB", 7.2, "512GB", 8.1)),
        ("Honor Magic7 Pro", ["Black", "Moon Shadow Grey"], S("256GB", 8.4, "512GB", 9.3)),
        ("Honor 400", ["Black", "Gold"], S("256GB", 4.1, "512GB", 4.8)),
    ],
    "Realme": [
        ("Realme GT 6", ["Silver", "Green"], S("256GB", 4.9, "512GB", 5.6)),
        ("Realme 14 Pro", ["Pearl White", "Suede Grey"], S("256GB", 3.9)),
        ("Realme GT 7 Pro", ["Mars Orange", "Galaxy Grey"], S("256GB", 7.0, "512GB", 7.9)),
    ],
}


def img(text: str, size: int) -> str:
    return f"https://placehold.co/{size}x{size}?text={quote_plus(text)}"


async def main() -> None:
    reset = "--reset" in sys.argv
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if reset:
            await conn.execute(delete(ImportModel))
            await conn.execute(delete(ImportBrand))

    async with async_session() as session:
        if (await session.scalar(select(func.count(ImportBrand.id)))) > 0:
            print("Xorijdan katalog bo'sh emas. Qayta yuklash uchun: --reset")
            return
        total = 0
        for i, (brand, models) in enumerate(DATA.items(), start=1):
            b = ImportBrand(name=brand, logo_url=img(brand, 300), sort_order=i)
            b.models = [
                ImportModel(name=name, image_url=img(name, 600), colors=colors, storages=storages, sort_order=n)
                for n, (name, colors, storages) in enumerate(models, start=1)
            ]
            total += len(models)
            session.add(b)
        await session.commit()
        print(f"OK: {len(DATA)} brend, {total} model.")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
