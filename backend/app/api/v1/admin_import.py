from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.core.deps import get_admin_user
from app.models.imports import ImportBrand, ImportModel
from app.schemas.imports import (
    AdminImportBrandOut,
    AdminImportModelOut,
    BrandCreate,
    BrandUpdate,
    ModelCreate,
    ModelUpdate,
)

router = APIRouter(prefix="/admin/import", tags=["admin-import"], dependencies=[Depends(get_admin_user)])


async def tree(session: AsyncSession) -> list[AdminImportBrandOut]:
    rows = (
        await session.scalars(
            select(ImportBrand).order_by(ImportBrand.sort_order, ImportBrand.id)
            .execution_options(populate_existing=True)
        )
    ).all()
    return [
        AdminImportBrandOut(
            id=b.id, name=b.name, logo_url=b.logo_url, is_active=b.is_active, sort_order=b.sort_order,
            models=[
                AdminImportModelOut(
                    id=m.id, name=m.name, image_url=m.image_url, colors=m.colors, storages=m.storages,
                    is_active=m.is_active, sort_order=m.sort_order,
                )
                for m in sorted(b.models, key=lambda x: -x.sort_order)  # yangi modellar tepada
            ],
        )
        for b in rows
    ]


@router.get("/brands", response_model=list[AdminImportBrandOut])
async def list_brands(session: AsyncSession = Depends(get_session)):
    return await tree(session)


@router.post("/brands", response_model=list[AdminImportBrandOut], status_code=201)
async def create_brand(body: BrandCreate, session: AsyncSession = Depends(get_session)):
    if await session.scalar(select(ImportBrand.id).where(func.lower(ImportBrand.name) == body.name.lower())):
        raise HTTPException(409, "Bunday brend allaqachon bor")
    last = await session.scalar(select(func.max(ImportBrand.sort_order)))
    session.add(ImportBrand(name=body.name, logo_url=body.logo_url, sort_order=(last or 0) + 1))
    await session.commit()
    return await tree(session)


@router.patch("/brands/{bid}", response_model=list[AdminImportBrandOut])
async def update_brand(bid: int, body: BrandUpdate, session: AsyncSession = Depends(get_session)):
    b = await session.get(ImportBrand, bid)
    if b is None:
        raise HTTPException(404, "Brend topilmadi")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None or k == "logo_url":
            setattr(b, k, v)
    await session.commit()
    return await tree(session)


@router.delete("/brands/{bid}", response_model=list[AdminImportBrandOut])
async def delete_brand(bid: int, session: AsyncSession = Depends(get_session)):
    b = await session.get(ImportBrand, bid)
    if b is None:
        raise HTTPException(404, "Brend topilmadi")
    if b.models:
        raise HTTPException(409, "Brend ichida modellar bor. Avval ularni o'chiring yoki brendni yashiring")
    await session.delete(b)
    await session.commit()
    return await tree(session)


@router.post("/brands/{bid}/models", response_model=list[AdminImportBrandOut], status_code=201)
async def create_model(bid: int, body: ModelCreate, session: AsyncSession = Depends(get_session)):
    if await session.get(ImportBrand, bid) is None:
        raise HTTPException(404, "Brend topilmadi")
    last = await session.scalar(select(func.max(ImportModel.sort_order)).where(ImportModel.brand_id == bid))
    session.add(ImportModel(
        brand_id=bid, name=body.name, image_url=body.image_url, colors=body.colors,
        storages=[s.model_dump() for s in body.storages], sort_order=(last or 0) + 1,
    ))
    await session.commit()
    return await tree(session)


@router.patch("/models/{mid}", response_model=list[AdminImportBrandOut])
async def update_model(mid: int, body: ModelUpdate, session: AsyncSession = Depends(get_session)):
    m = await session.get(ImportModel, mid)
    if m is None:
        raise HTTPException(404, "Model topilmadi")
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k == "image_url":
            m.image_url = v
        elif v is not None:
            setattr(m, k, v)  # colors/storages: yangi ro'yxat sifatida o'rnatiladi
    await session.commit()
    return await tree(session)


@router.delete("/models/{mid}", response_model=list[AdminImportBrandOut])
async def delete_model(mid: int, session: AsyncSession = Depends(get_session)):
    m = await session.get(ImportModel, mid)
    if m is None:
        raise HTTPException(404, "Model topilmadi")
    await session.delete(m)
    await session.commit()
    return await tree(session)
