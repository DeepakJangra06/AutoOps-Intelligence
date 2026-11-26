"""HTTP route modules."""

from fastapi import APIRouter

from app.routes.ai import router as ai_router
from app.routes.agentic_healing import router as agentic_healing_router
from app.routes.health import router as health_router
from app.routes.rag import router as rag_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(ai_router)
api_router.include_router(agentic_healing_router)
api_router.include_router(rag_router)

__all__ = ["api_router"]
