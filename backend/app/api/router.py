from fastapi import APIRouter

from app.api.v1 import admin, admin_import, catalog, imports, orders, product_upload

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(catalog.router)
api_router.include_router(orders.router)
api_router.include_router(admin.router)
api_router.include_router(imports.router)
api_router.include_router(admin_import.router)
api_router.include_router(product_upload.router)
