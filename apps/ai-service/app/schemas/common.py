"""Shared response envelopes and health schemas."""

from __future__ import annotations

from typing import Any, Generic, Optional, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class ServiceMeta(BaseModel):
    service: str = "ai-service"
    version: str = "0.1.0"
    foundation_only: bool = Field(
        default=True,
        description="True while AI feature implementations are scaffolded only",
    )


class HealthResponse(BaseModel):
    status: str
    service: str = "ai-service"
    version: str = "0.1.0"
    timestamp: str
    openai_configured: bool
    model: str
    environment: str
    vector_store_status: str


class SuccessResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T
    meta: Optional[dict[str, Any]] = None
