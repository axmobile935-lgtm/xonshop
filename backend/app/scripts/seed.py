"""Test ma'lumotlarni yuklash.

Ishga tushirish (backend/ papkasidan):
    python -m app.scripts.seed            # bo'sh bazaga yuklaydi
    python -m app.scripts.seed --reset    # jadvallarni qayta yaratib yuklaydi
"""
import asyncio
import sys
from decimal import Decimal

from sqlalchemy import func, select

import app.models  # noqa: F401  (barcha modellar metadata'ga yuklansin)
from app.core.database import Base, async_session, engine
from app.models import Brand, Category, Product, ProductImage, ProductVariant

BRANDS = ["Apple", "Samsung", "Xiaomi", "Logitech", "Anker", "Baseus", "Canon", "Sony"]

# (slug, nom, [(sub_slug, sub_nom), ...])
CATEGORIES = [
    ("pc", "PC", [("pc-aksessuarlar", "Aksessuarlar"), ("pc-giloflar", "G'iloflar")]),
    ("mobile", "Mobile", [("mobile-aksessuarlar", "Aksessuarlar"), ("mobile-giloflar", "G'iloflar")]),
    ("camera", "Camera", [("camera-aksessuarlar", "Aksessuarlar"), ("camera-giloflar", "G'iloflar")]),
]

# variant: (rang, model, o'lcham, qoldiq)
# mahsulot: (sku, nom, brend, kategoriya_slug, narx, yangi, tavsif, [variantlar])
PRODUCTS = [
    ("PC-LG-MX3S", "Logitech MX Master 3S simsiz sichqoncha", "Logitech", "pc-aksessuarlar",
     1_150_000, True, "8000 DPI, sokin tugmalar, USB-C.",
     [("Graphite", None, None, 15), ("Pale Grey", None, None, 8)]),
    ("PC-LG-K380", "Logitech K380 Bluetooth klaviatura", "Logitech", "pc-aksessuarlar",
     520_000, False, "3 ta qurilmaga ulanadi.",
     [("Black", None, None, 20), ("Rose", None, None, 0)]),
    ("PC-AN-HUB7", "Anker 7-in-1 USB-C Hub", "Anker", "pc-aksessuarlar",
     690_000, True, "HDMI 4K, 2x USB-A, SD/microSD, PD 85W.",
     [("Grey", None, None, 12)]),
    ("PC-BS-SLV", "Noutbuk g'ilofi (sleeve)", "Baseus", "pc-giloflar",
     210_000, False, "Suvdan himoyalangan neopren g'ilof.",
     [("Black", None, '13"', 10), ("Black", None, '14"', 7), ("Grey", None, '16"', 5)]),

    ("MOB-BS-GAN65", "Baseus 65W GaN zaryadlovchi", "Baseus", "mobile-aksessuarlar",
     280_000, True, "2xUSB-C + USB-A, GaN5.",
     [("White", None, None, 30), ("Black", None, None, 25)]),
    ("MOB-AN-PC20", "Anker PowerCore 20000 powerbank", "Anker", "mobile-aksessuarlar",
     540_000, False, "20000 mAh, 22.5W.",
     [("Black", None, None, 14)]),
    ("MOB-SM-25W", "Samsung 25W tezkor zaryadlovchi", "Samsung", "mobile-aksessuarlar",
     190_000, False, "USB-C PD 3.0.",
     [("White", None, None, 40)]),
    ("MOB-AP-15PCASE", "iPhone 15 Pro silikon g'ilof", "Apple", "mobile-giloflar",
     450_000, True, "MagSafe qo'llab-quvvatlaydi.",
     [("Black", "iPhone 15 Pro", None, 10), ("Blue", "iPhone 15 Pro", None, 6),
      ("Black", "iPhone 15 Pro Max", None, 9)]),
    ("MOB-XM-N13CASE", "Redmi Note 13 shaffof g'ilof", "Xiaomi", "mobile-giloflar",
     60_000, False, "Zarbaga chidamli TPU.",
     [("Clear", "Redmi Note 13", None, 50), ("Clear", "Redmi Note 13 Pro", None, 35)]),

    ("CAM-CN-LPE6", "Canon LP-E6NH akkumulyator", "Canon", "camera-aksessuarlar",
     780_000, True, "EOS R/5D/80D uchun.",
     [("Black", "LP-E6NH", None, 9)]),
    ("CAM-SN-FZ100", "Sony NP-FZ100 akkumulyator", "Sony", "camera-aksessuarlar",
     820_000, False, "Alpha A7/A9 seriyasi uchun.",
     [("Black", "NP-FZ100", None, 6)]),
    ("CAM-SN-LCSU21", "Sony LCS-U21 kamera g'ilofi", "Sony", "camera-giloflar",
     150_000, False, "Yumshoq himoya g'ilofi.",
     [("Black", None, "S", 11), ("Black", None, "M", 4)]),
    ("CAM-CN-BAG", "Canon kamera sumkasi", "Canon", "camera-giloflar",
     390_000, True, "Obyektiv uchun bo'limlar bilan.",
     [("Black", None, "M", 8), ("Black", None, "L", 3)]),
]


def slugify(s: str) -> str:
    return s.lower().replace(" ", "-")


async def seed() -> None:
    reset = "--reset" in sys.argv
    async with engine.begin() as conn:
        if reset:
            await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    async with async_session() as session:
        if (await session.scalar(select(func.count(Category.id)))) > 0:
            print("Baza bo'sh emas. Qayta yuklash uchun: --reset")
            return

        brands = {n: Brand(name=n, slug=slugify(n)) for n in BRANDS}
        session.add_all(brands.values())

        cats: dict[str, Category] = {}
        for i, (slug, name, subs) in enumerate(CATEGORIES):
            parent = Category(name=name, slug=slug, sort_order=i)
            session.add(parent)
            await session.flush()
            cats[slug] = parent
            for j, (sslug, sname) in enumerate(subs):
                sub = Category(name=sname, slug=sslug, parent_id=parent.id, sort_order=j)
                session.add(sub)
                cats[sslug] = sub
        await session.flush()

        for sku, name, brand, cat_slug, price, is_new, desc, variants in PRODUCTS:
            product = Product(
                sku=sku, name=name, description=desc, price=Decimal(price), is_new=is_new,
                brand_id=brands[brand].id, category_id=cats[cat_slug].id,
            )
            product.variants = [
                ProductVariant(sku=f"{sku}-{n:02d}", color=c, model=m, size=s, stock=st)
                for n, (c, m, s, st) in enumerate(variants, start=1)
            ]
            product.images = [
                ProductImage(url=f"https://placehold.co/600x600?text={sku}", sort_order=0)
            ]
            session.add(product)

        await session.commit()
        print(f"OK: {len(CATEGORIES)} kategoriya, {len(BRANDS)} brend, {len(PRODUCTS)} mahsulot.")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed())
