"""Authentication for internal API-to-AI service requests."""

from __future__ import annotations

import secrets

from fastapi import Depends, HTTPException, status
from fastapi.security import APIKeyHeader

from app.core.config import get_settings
from app.core.exceptions import ConfigurationError

_ai_service_token_header = APIKeyHeader(
    name="X-AI-Service-Token",
    auto_error=False,
)


def require_ai_service_token(
    token: str | None = Depends(_ai_service_token_header),
) -> None:
    expected_token = get_settings().ai_service_internal_token
    if not expected_token:
        raise ConfigurationError("AI service internal authentication is not configured.")
    if not token or not secrets.compare_digest(token, expected_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal service token",
        )
