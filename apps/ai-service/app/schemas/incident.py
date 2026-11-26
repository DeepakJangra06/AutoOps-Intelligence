"""Schemas for AI incident investigation."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class InvestigateIncidentRequest(BaseModel):
    project_id: str = Field(..., min_length=1, max_length=128)
    incident_summary: str = Field(..., min_length=1, max_length=8000)
    symptoms: List[str] = Field(default_factory=list)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    recent_events: List[str] = Field(default_factory=list)
    deployment_id: Optional[str] = Field(default=None, max_length=128)


class InvestigateIncidentResponse(BaseModel):
    investigation: str
    likely_causes: List[str]
    recommended_actions: List[str]
    model: str
    foundation: bool = True
    notes: str = "Incident investigation foundation endpoint verified. Agentic investigation arrives later."
