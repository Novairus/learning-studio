from fastapi import APIRouter
from app.api.v1.courses import router as courses_router
from app.api.v1.blocks import router as blocks_router
from app.api.v1.graph import router as graph_router
from app.api.v1.videos import router as videos_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(courses_router)
api_router.include_router(blocks_router)
api_router.include_router(graph_router)
api_router.include_router(videos_router)
