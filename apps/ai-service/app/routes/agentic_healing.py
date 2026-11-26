"""Authenticated LangGraph workflow endpoints called by the AutoOps API."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Header, HTTPException

from app.core.config import get_settings
from app.core.exceptions import ConfigurationError
from app.schemas.agentic_healing import (
    AgenticHealingApprovalRequest,
    AgenticHealingRequest,
    AgenticHealingResponse,
)
from app.services.agentic_healing_workflow import agentic_healing_workflow

router = APIRouter(prefix="/api/agentic-healing", tags=["Agentic Healing"])


def _authorize_internal_call(provided_token: str | None) -> None:
    expected_token = get_settings().agentic_healing_internal_token
    if not expected_token:
        raise ConfigurationError("Agentic healing internal authentication is not configured.")
    if not provided_token or not secrets.compare_digest(provided_token, expected_token):
        raise HTTPException(status_code=401, detail="Invalid internal service token")


@router.post("/runs", response_model=AgenticHealingResponse)
async def start_run(
    payload: AgenticHealingRequest,
    x_agentic_internal_token: str | None = Header(default=None),
) -> AgenticHealingResponse:
    _authorize_internal_call(x_agentic_internal_token)
    return await agentic_healing_workflow.start(payload)


@router.post("/runs/{run_id}/approval", response_model=AgenticHealingResponse)
async def decide_approval(
    run_id: str,
    payload: AgenticHealingApprovalRequest,
    x_agentic_internal_token: str | None = Header(default=None),
) -> AgenticHealingResponse:
    _authorize_internal_call(x_agentic_internal_token)
    return await agentic_healing_workflow.approve(run_id, payload)
