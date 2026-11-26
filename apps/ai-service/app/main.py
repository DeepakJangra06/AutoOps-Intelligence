"""AutoOps Intelligence — AI microservice entrypoint."""

from __future__ import annotations

import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, get_logger, log_extra
from app.routes import api_router

_SERVICE_ROOT = Path(__file__).resolve().parents[1]
_REPO_ROOT = _SERVICE_ROOT.parent.parent
load_dotenv(_REPO_ROOT / ".env")
load_dotenv(_SERVICE_ROOT / ".env", override=True)

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info(
        "ai_service_starting",
        extra=log_extra(
            version=__version__,
            env=settings.ai_service_env,
            openai_configured=settings.openai_configured,
            model=settings.openai_model,
        ),
    )
    if not settings.openai_configured:
        logger.warning(
            "OPENAI_API_KEY is not set; LLM-backed endpoints will return CONFIGURATION_ERROR until configured."
        )
    yield
    logger.info("ai_service_stopped")


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="AutoOps AI Service",
        description=(
            "Dedicated AI microservice for AutoOps Intelligence: "
            "Copilot chat, repository analysis, infrastructure guidance, "
            "risk explanation, and incident investigation. "
            "Foundation phase — endpoints are wired and validated; full agentic features follow later."
        ),
        version=__version__,
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def request_logging_middleware(request: Request, call_next) -> Response:  # type: ignore[no-untyped-def]
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "http_request",
            extra=log_extra(
                request_id=request_id,
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration_ms=duration_ms,
            ),
        )
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)
    application.include_router(api_router)
    return application


app = create_app()
