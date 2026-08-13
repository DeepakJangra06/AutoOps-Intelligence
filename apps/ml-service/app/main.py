"""AutoOps Intelligence — ML Risk Prediction Service Entrypoint."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.risk_router import router as risk_router
from app.services.predictor import predictor_service


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Ensures model is trained/loaded on startup."""
    active_version = os.getenv("MODEL_VERSION", "v1.0.0")
    predictor_service.load_model(active_version)
    yield


app = FastAPI(
    title="AutoOps ML Service — Deployment Risk Prediction",
    description="Machine Learning service for predicting deployment failure probability and automating approval guardrails.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Mount risk prediction and model endpoints
app.include_router(risk_router)


@app.get("/health", tags=["System"])
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "ml-service",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "model_version": predictor_service.version,
    }
