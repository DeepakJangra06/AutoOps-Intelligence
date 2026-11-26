"""Structured schemas for evidence-grounded incident investigation."""

from __future__ import annotations

from typing import Any, Dict, List, Literal

from pydantic import BaseModel, Field


IncidentSeverity = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"]


class InvestigateIncidentRequest(BaseModel):
    project_id: str = Field(..., min_length=1, max_length=128)
    incident_summary: str = Field(..., min_length=1, max_length=8000)
    affected_service: str = Field(default="Unknown", max_length=256)
    symptoms: List[str] = Field(default_factory=list, max_length=50)
    observed_evidence: List[str] = Field(default_factory=list, max_length=200)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    log_evidence: List[str] = Field(default_factory=list, max_length=200)
    docker_container_status: List[str] = Field(default_factory=list, max_length=100)
    kubernetes_pod_status: List[str] = Field(default_factory=list, max_length=100)
    deployment_history: List[Dict[str, Any]] = Field(default_factory=list, max_length=50)
    previous_incidents: List[Dict[str, Any]] = Field(default_factory=list, max_length=50)
    source_availability: Dict[str, str] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list, max_length=50)


class IncidentRootCauseHypothesis(BaseModel):
    hypothesis: str = Field(..., min_length=1)
    supporting_evidence: List[str] = Field(default_factory=list)
    confidence: float = Field(..., ge=0.0, le=1.0)
    status: Literal["hypothesis"] = "hypothesis"


class IncidentInvestigationLLMOutput(BaseModel):
    summary: str = Field(..., min_length=1)
    severity: IncidentSeverity
    confidence: float = Field(..., ge=0.0, le=1.0)
    uncertainty: str = Field(..., min_length=1)
    possible_root_causes: List[IncidentRootCauseHypothesis] = Field(default_factory=list)
    recommended_recovery_actions: List[str] = Field(default_factory=list)
    verification_steps: List[str] = Field(default_factory=list)


class InvestigateIncidentResponse(BaseModel):
    incident_summary: str
    severity: IncidentSeverity
    affected_service: str
    observed_symptoms: List[str]
    relevant_log_evidence: List[str]
    possible_root_causes: List[IncidentRootCauseHypothesis]
    confidence: float
    uncertainty: str
    recommended_recovery_actions: List[str]
    verification_steps: List[str]
    observed_evidence: List[str]
    source_availability: Dict[str, str]
    warnings: List[str]
    model: str
    foundation: bool = False
