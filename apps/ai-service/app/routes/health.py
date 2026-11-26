"""Health check routes."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter

from app import __version__
from app.core.config import get_settings
from app.schemas.common import HealthResponse

router = APIRouter(tags=["System"])


@router.get("/api/ai/health", response_model=HealthResponse)
@router.get("/health", response_model=HealthResponse, include_in_schema=False)
def health() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service="ai-service",
        version=__version__,
        timestamp=datetime.now(timezone.utc).isoformat(),
        openai_configured=settings.openai_configured,
        model=settings.openai_model,
        environment=settings.ai_service_env,
    )
