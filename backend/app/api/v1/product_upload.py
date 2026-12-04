import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.core.deps import get_admin_user

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(get_admin_user)]
)

UPLOADS_DIR = Path(__file__).resolve().parents[3] / "uploads" / "products"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

MAX_SIZE = 10 * 1024 * 1024

@router.post("/upload-image")
async def upload_product_image(file: UploadFile = File(...)):
    data = await file.read(MAX_SIZE + 1)

    if len(data) > MAX_SIZE:
        raise HTTPException(413, "Rasm hajmi 10 MB dan oshmasin")

    signatures = {
        b"\xff\xd8\xff": "jpg",
        b"\x89PNG\r\n\x1a\n": "png",
    }

    ext = None

    for signature, extension in signatures.items():
        if data.startswith(signature):
            ext = extension
            break

    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        ext = "webp"

    if ext is None:
        raise HTTPException(400, "Faqat JPG, PNG yoki WEBP rasm yuklang")

    filename = f"{uuid.uuid4().hex}.{ext}"
    path = UPLOADS_DIR / filename

    path.write_bytes(data)

    return {
        "url": f"/uploads/products/{filename}"
    }
