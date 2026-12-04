from pydantic import BaseModel, Field, field_validator


def _blank(v):
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


class StorageIn(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    price: float = Field(gt=0)

    _clean = field_validator("label", mode="before")(_blank)


def _colors(v):
    if v is None:
        return v
    out = []
    for c in v:
        c = (c or "").strip()
        if c and c not in out:
            out.append(c)
    if not out:
        raise ValueError("Kamida bitta rang kiriting")
    return out


def _storages(v):
    if v is None:
        return v
    if not v:
        raise ValueError("Kamida bitta xotira va narx kiriting")
    labels = [s.label for s in v]
    if len(set(labels)) != len(labels):
        raise ValueError("Bir xil xotira takrorlangan")
    return v


class ModelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    image_url: str | None = None
    colors: list[str]
    storages: list[StorageIn]

    _c1 = field_validator("name", "image_url", mode="before")(_blank)
    _c2 = field_validator("colors")(_colors)
    _c3 = field_validator("storages")(_storages)


class ModelUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    image_url: str | None = None
    colors: list[str] | None = None
    storages: list[StorageIn] | None = None
    is_active: bool | None = None

    _c1 = field_validator("name", "image_url", mode="before")(_blank)
    _c2 = field_validator("colors")(_colors)
    _c3 = field_validator("storages")(_storages)


class BrandCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    logo_url: str | None = None

    _c = field_validator("name", "logo_url", mode="before")(_blank)


class BrandUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    logo_url: str | None = None
    is_active: bool | None = None
    sort_order: int | None = None

    _c = field_validator("name", "logo_url", mode="before")(_blank)


# ---- chiqish ----
class ImportModelOut(BaseModel):
    id: int
    name: str
    image_url: str | None
    colors: list[str]
    storages: list[StorageIn]
    min_price: float


class ImportBrandOut(BaseModel):
    id: int
    name: str
    logo_url: str | None
    model_count: int


class AdminImportModelOut(BaseModel):
    id: int
    name: str
    image_url: str | None
    colors: list[str]
    storages: list[StorageIn]
    is_active: bool
    sort_order: int


class AdminImportBrandOut(BaseModel):
    id: int
    name: str
    logo_url: str | None
    is_active: bool
    sort_order: int
    models: list[AdminImportModelOut]
