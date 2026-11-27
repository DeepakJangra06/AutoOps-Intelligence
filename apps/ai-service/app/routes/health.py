"""Health check routes."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter

from app import __version__
from app.core.config import get_settings
from app.core.logging import get_logger
from app.schemas.common import HealthResponse
from app.services.rag_vector_store import rag_vector_store

router = APIRouter(tags=["System"])
logger = get_logger(__name__)


@router.get("/api/ai/health", response_model=HealthResponse)
@router.get("/health", response_model=HealthResponse, include_in_schema=False)
def health() -> HealthResponse:
    settings = get_settings()
    vector_store_status = "ok"
    try:
        rag_vector_store.heartbeat()
    except Exception as exc:  # noqa: BLE001
        vector_store_status = "unavailable"
        logger.warning("vector_store_health_check_failed error=%s", exc)

    return HealthResponse(
        status="ok" if vector_store_status == "ok" else "degraded",
        service="ai-service",
        version=__version__,
        timestamp=datetime.now(timezone.utc).isoformat(),
        openai_configured=settings.openai_configured,
        model=settings.openai_model,
        environment=settings.ai_service_env,
        vector_store_status=vector_store_status,
    )
