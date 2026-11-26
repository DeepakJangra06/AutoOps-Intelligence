"""Application-specific exceptions and FastAPI error handlers."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import get_logger

logger = get_logger(__name__)


class AIServiceError(Exception):
    """Base error for AI service domain failures."""

    def __init__(
        self,
        message: str,
        *,
        code: str = "AI_SERVICE_ERROR",
        status_code: int = 500,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.details = details or {}


class ConfigurationError(AIServiceError):
    """Raised when required external configuration (e.g. API keys) is missing."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            message,
            code="CONFIGURATION_ERROR",
            status_code=503,
            details=details,
        )


class LLMProviderError(AIServiceError):
    """Raised when the upstream LLM provider fails."""

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(
            message,
            code="LLM_PROVIDER_ERROR",
            status_code=502,
            details=details,
        )


class FeatureNotImplementedError(AIServiceError):
    """Raised for foundation stubs that are not fully implemented yet."""

    def __init__(self, feature: str) -> None:
        super().__init__(
            f"AI feature '{feature}' foundation is available but full implementation is not enabled yet.",
            code="FEATURE_NOT_IMPLEMENTED",
            status_code=501,
            details={"feature": feature},
        )


def _error_body(
    *,
    code: str,
    message: str,
    details: Any = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "success": False,
        "error": {
            "code": code,
            "message": message,
        },
    }
    if details is not None:
        body["error"]["details"] = details
    return body


def _sanitize_validation_errors(errors: list[dict]) -> list[dict]:
    """Pydantic v2 error dicts may contain non-serializable objects (e.g. ValueError)
    in the ``ctx`` field.  Convert them to strings so they survive json.dumps."""
    sanitized = []
    for error in errors:
        entry: dict[str, Any] = {k: v for k, v in error.items() if k != "ctx"}
        if "ctx" in error:
            entry["ctx"] = {k: str(v) for k, v in error["ctx"].items()}
        sanitized.append(entry)
    return sanitized


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AIServiceError)
    async def handle_ai_service_error(_request: Request, exc: AIServiceError) -> JSONResponse:
        logger.warning("ai_service_error code=%s message=%s", exc.code, exc.message)
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_body(code=exc.code, message=exc.message, details=exc.details or None),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        logger.info("validation_error details=%s", exc.errors())
        return JSONResponse(
            status_code=422,
            content=_error_body(
                code="VALIDATION_ERROR",
                message="Request validation failed",
                details=_sanitize_validation_errors(exc.errors()),
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_body(
                code="HTTP_ERROR",
                message=str(exc.detail),
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content=_error_body(
                code="INTERNAL_SERVER_ERROR",
                message="An unexpected error occurred in the AI service",
            ),
        )
