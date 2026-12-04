import re
import uuid
from pathlib import Path
from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.catalog import to_out
from app.core.database import get_session
from app.core.deps import get_admin_user
from app.models import Brand, Category, Order, OrderStatus, Product, ProductImage, ProductVariant, User
from app.schemas.admin import (
    AdminCategoryLeaf,
    AdminCategoryOut,
    AdminOrderOut,
    AdminProductOut,
    CategoryCreate,
    CategoryUpdate,
    OrderStatusIn,
    ProductCreate,
    ProductUpdate,
    VariantIn,
    VariantUpdate,
)
from app.schemas.order import OrderOut
from app.services.notify import STATUS_TEXT, send_message
from app.services.order_actions import cancel_and_restock

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(get_admin_user)])

PRODUCT_IMAGES_DIR = Path(__file__).resolve().parents[3] / "uploads" / "products"
PRODUCT_IMAGES_DIR.mkdir(parents=True, exist_ok=True)
MAX_PRODUCT_IMAGE = 10 * 1024 * 1024


def sniff_product_image(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


@router.post("/upload-image")
async def upload_product_image(file: UploadFile = File(...)):
    data = await file.read(MAX_PRODUCT_IMAGE + 1)

    if len(data) > MAX_PRODUCT_IMAGE:
        raise HTTPException(413, "Rasm hajmi 10 MB dan oshmasin")

    ext = sniff_product_image(data)
    if ext is None:
        raise HTTPException(400, "Faqat JPG, PNG yoki WEBP rasm yuklang")

    filename = f"{uuid.uuid4().hex}.{ext}"
    path = PRODUCT_IMAGES_DIR / filename
    path.write_bytes(data)

    return {"image_url": f"/uploads/products/{filename}"}


def dec(x):
    return None if x is None else Decimal(str(x))


def slugify(s: str) -> str:
    return s.strip().lower().replace(" ", "-")


async def load_product(session: AsyncSession, pid: int) -> Product:
    q = select(Product).where(Product.id == pid).execution_options(populate_existing=True)
    p = (await session.scalars(q)).unique().one_or_none()
    if p is None:
        raise HTTPException(404, "Mahsulot topilmadi")
    return p


def out(p: Product) -> AdminProductOut:
    return AdminProductOut(**to_out(p).model_dump(), is_active=p.is_active)


async def brand_id_for(session: AsyncSession, name: str | None) -> int | None:
    if not name:
        return None
    b = await session.scalar(select(Brand).where(Brand.slug == slugify(name)))
    if b is None:
        b = Brand(name=name, slug=slugify(name))
        session.add(b)
        await session.flush()
    return b.id


async def category_id_for(session: AsyncSession, slug: str) -> int:
    cid = await session.scalar(select(Category.id).where(Category.slug == slug))
    if cid is None:
        raise HTTPException(422, "Kategoriya topilmadi")
    return cid


@router.get("/products", response_model=list[AdminProductOut])
async def list_products(q: str | None = None, session: AsyncSession = Depends(get_session)):
    conds = []
    if q and q.strip():
        like = f"%{q.strip()}%"
        conds.append(or_(Product.name.ilike(like), Product.sku.ilike(like)))
    rows = (
        await session.scalars(select(Product).where(*conds).order_by(Product.id.desc()).limit(200))
    ).unique().all()
    return [out(p) for p in rows]


@router.post("/products", response_model=AdminProductOut, status_code=201)
async def create_product(body: ProductCreate, session: AsyncSession = Depends(get_session)):
    if await session.scalar(select(Product.id).where(Product.sku == body.sku)):
        raise HTTPException(409, "Bu artikul (SKU) allaqachon bor")
    combos = [(v.color, v.model, v.size) for v in body.variants]
    if len(set(combos)) != len(combos):
        raise HTTPException(422, "Bir xil variant takrorlangan")

    p = Product(
        sku=body.sku, name=body.name, description=body.description, price=dec(body.price),
        old_price=dec(body.old_price), is_new=body.is_new, is_active=body.is_active,
        brand_id=await brand_id_for(session, body.brand),
        category_id=await category_id_for(session, body.category_slug),
    )
    p.variants = [
        ProductVariant(
            sku=f"{body.sku}-{n:02d}", color=v.color, model=v.model, size=v.size,
            stock=v.stock, price_override=dec(v.price_override),
        )
        for n, v in enumerate(body.variants, start=1)
    ]
    p.images = [ProductImage(url=body.image_url or f"https://placehold.co/600x600?text={body.sku}")]
    session.add(p)
    await session.commit()
    return out(await load_product(session, p.id))


@router.patch("/products/{pid}", response_model=AdminProductOut)
async def update_product(pid: int, body: ProductUpdate, session: AsyncSession = Depends(get_session)):
    p = await load_product(session, pid)
    data = body.model_dump(exclude_unset=True)

    for f in ("name", "price", "is_new", "is_active"):
        if data.get(f) is not None:
            setattr(p, f, dec(data[f]) if f == "price" else data[f])
    if "description" in data:
        p.description = data["description"]
    if "old_price" in data:
        p.old_price = dec(data["old_price"])
    if "brand" in data:
        p.brand_id = await brand_id_for(session, data["brand"])
    if data.get("category_slug"):
        p.category_id = await category_id_for(session, data["category_slug"])
    if data.get("image_url"):
        if p.images:
            p.images[0].url = data["image_url"]
        else:
            p.images.append(ProductImage(url=data["image_url"]))

    await session.commit()
    return out(await load_product(session, pid))


@router.post("/products/{pid}/variants", response_model=AdminProductOut, status_code=201)
async def add_variant(pid: int, body: VariantIn, session: AsyncSession = Depends(get_session)):
    p = await load_product(session, pid)
    if any((v.color, v.model, v.size) == (body.color, body.model, body.size) for v in p.variants):
        raise HTTPException(409, "Bunday variant allaqachon bor")
    taken = {v.sku for v in p.variants}
    n = len(p.variants) + 1
    while f"{p.sku}-{n:02d}" in taken:
        n += 1
    p.variants.append(
        ProductVariant(
            sku=f"{p.sku}-{n:02d}", color=body.color, model=body.model, size=body.size,
            stock=body.stock, price_override=dec(body.price_override),
        )
    )
    await session.commit()
    return out(await load_product(session, pid))


@router.patch("/variants/{vid}", response_model=AdminProductOut)
async def update_variant(vid: int, body: VariantUpdate, session: AsyncSession = Depends(get_session)):
    v = await session.get(ProductVariant, vid)
    if v is None:
        raise HTTPException(404, "Variant topilmadi")
    for k, val in body.model_dump(exclude_unset=True).items():
        if k == "stock" and val is None:
            continue
        setattr(v, k, dec(val) if k == "price_override" else val)
    pid = v.product_id
    await session.commit()
    return out(await load_product(session, pid))


def to_admin_order(o: Order, u: User) -> AdminOrderOut:
    name = " ".join(x for x in (u.first_name, u.last_name) if x) or "Noma'lum"
    return AdminOrderOut(
        **OrderOut.model_validate(o).model_dump(),
        customer_name=name, customer_username=u.username, customer_telegram_id=u.telegram_id,
        passport=o.passport,
    )


@router.get("/orders", response_model=list[AdminOrderOut])
async def list_orders(status: OrderStatus | None = None, session: AsyncSession = Depends(get_session)):
    q = select(Order, User).join(User, User.id == Order.user_id).order_by(Order.id.desc()).limit(100)
    if status:
        q = q.where(Order.status == status)
    return [to_admin_order(o, u) for o, u in (await session.execute(q)).all()]


@router.patch("/orders/{oid}", response_model=AdminOrderOut)
async def set_order_status(
    oid: int, body: OrderStatusIn, bg: BackgroundTasks, session: AsyncSession = Depends(get_session)
):
    o = await session.get(Order, oid)
    if o is None:
        raise HTTPException(404, "Buyurtma topilmadi")
    u = await session.get(User, o.user_id)

    if o.status != body.status:
        if o.status == OrderStatus.CANCELLED:
            raise HTTPException(409, "Bekor qilingan buyurtmani qayta tiklab bo'lmaydi")
        if body.status == OrderStatus.CANCELLED:
            await cancel_and_restock(session, o)
        else:
            o.status = body.status
        await session.commit()
        await session.refresh(o)
        bg.add_task(send_message, u.telegram_id, f"Buyurtma #{o.id}: {STATUS_TEXT[o.status.value]}")
    return to_admin_order(o, u)


def make_slug(name: str, prefix: str | None) -> str:
    base = name.lower()
    for ch in "'`\u2018\u2019\u02bb\u02bc":
        base = base.replace(ch, "")
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-") or "bolim"
    return f"{prefix}-{base}" if prefix else base


async def unique_slug(session: AsyncSession, slug: str) -> str:
    cand, n = slug, 2
    while await session.scalar(select(Category.id).where(Category.slug == cand)):
        cand = f"{slug}-{n}"
        n += 1
    return cand


async def category_tree(session: AsyncSession) -> list[AdminCategoryOut]:
    rows = (
        await session.scalars(
            select(Category).where(Category.parent_id.is_(None))
            .options(selectinload(Category.children)).order_by(Category.sort_order, Category.id)
        )
    ).all()
    counts = dict((await session.execute(select(Product.category_id, func.count()).group_by(Product.category_id))).all())

    def leaf(c: Category) -> dict:
        return dict(id=c.id, name=c.name, slug=c.slug, is_active=c.is_active,
                    sort_order=c.sort_order, product_count=counts.get(c.id, 0))

    return [
        AdminCategoryOut(**leaf(c), children=[AdminCategoryLeaf(**leaf(ch)) for ch in c.children])
        for c in rows
    ]


@router.get("/categories", response_model=list[AdminCategoryOut])
async def admin_categories(session: AsyncSession = Depends(get_session)):
    return await category_tree(session)


@router.post("/categories", response_model=list[AdminCategoryOut], status_code=201)
async def create_category(body: CategoryCreate, session: AsyncSession = Depends(get_session)):
    parent = None
    if body.parent_slug:
        parent = await session.scalar(select(Category).where(Category.slug == body.parent_slug))
        if parent is None:
            raise HTTPException(404, "Asosiy bo'lim topilmadi")
        if parent.parent_id is not None:
            raise HTTPException(422, "Ichki bo'lim ichida yana bo'lim yaratib bo'lmaydi")

    pid = parent.id if parent else None
    same = await session.scalar(
        select(Category.id).where(Category.parent_id.is_(pid) if pid is None else Category.parent_id == pid,
                                  func.lower(Category.name) == body.name.lower())
    )
    if same:
        raise HTTPException(409, "Bunday nomli bo'lim allaqachon bor")

    last = await session.scalar(
        select(func.max(Category.sort_order)).where(
            Category.parent_id.is_(None) if pid is None else Category.parent_id == pid)
    )
    session.add(Category(
        name=body.name, parent_id=pid, sort_order=(last or 0) + 1,
        slug=await unique_slug(session, make_slug(body.name, parent.slug if parent else None)),
    ))
    await session.commit()
    return await category_tree(session)


@router.patch("/categories/{cid}", response_model=list[AdminCategoryOut])
async def update_category(cid: int, body: CategoryUpdate, session: AsyncSession = Depends(get_session)):
    c = await session.get(Category, cid)
    if c is None:
        raise HTTPException(404, "Bo'lim topilmadi")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(c, k, v)
    await session.commit()
    return await category_tree(session)


@router.delete("/categories/{cid}", response_model=list[AdminCategoryOut])
async def delete_category(cid: int, session: AsyncSession = Depends(get_session)):
    c = await session.get(Category, cid)
    if c is None:
        raise HTTPException(404, "Bo'lim topilmadi")
    if await session.scalar(select(Category.id).where(Category.parent_id == cid).limit(1)):
        raise HTTPException(409, "Ichida ichki bo'limlar bor, avval ularni o'chiring")
    if await session.scalar(select(Product.id).where(Product.category_id == cid).limit(1)):
        raise HTTPException(409, "Bu bo'limda mahsulotlar bor. O'chirmasdan, 'Yashirish' tugmasidan foydalaning")
    await session.delete(c)
    await session.commit()
    return await category_tree(session)
