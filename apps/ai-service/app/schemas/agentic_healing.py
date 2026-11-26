"""Contracts for the controlled agentic self-healing workflow."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


RecoveryAction = Literal[
    "RESTART_CONTAINER",
    "ROLLBACK_DEPLOYMENT",
    "SCALE_SERVICE",
    "NOTIFY_ADMIN",
]


class AgenticHealingRequest(BaseModel):
    run_id: str = Field(..., min_length=1, max_length=128)
    project_id: str = Field(..., min_length=1, max_length=128)
    requested_by: str = Field(..., min_length=1, max_length=128)
    requester_role: Literal["ADMIN", "DEVELOPER", "VIEWER"]
    incident_summary: str = Field(..., min_length=1, max_length=8000)
    affected_service: str = Field(..., min_length=1, max_length=256)
    health: dict[str, Any] = Field(default_factory=dict)
    metrics: dict[str, Any] = Field(default_factory=dict)
    logs: list[str] = Field(default_factory=list, max_length=100)
    deployments: list[dict[str, Any]] = Field(default_factory=list, max_length=20)
    previous_incidents: list[dict[str, Any]] = Field(default_factory=list, max_length=20)
    evidence_warnings: list[str] = Field(default_factory=list, max_length=50)
    simulation_mode: bool = True
    max_replicas: int = Field(default=10, ge=1, le=100)


class AgenticHealingApprovalRequest(BaseModel):
    approved: bool
    approver_id: str = Field(..., min_length=1, max_length=128)
    approver_role: Literal["ADMIN", "DEVELOPER", "VIEWER"]
    reason: str = Field(default="", max_length=1000)


class RecoveryProposal(BaseModel):
    action: RecoveryAction
    reason: str = Field(..., min_length=1, max_length=2000)
    target: str | None = Field(default=None, max_length=256)
    desired_replicas: int | None = Field(default=None, ge=1, le=100)


class AgenticWorkflowStep(BaseModel):
    name: str
    status: Literal["COMPLETED", "WAITING", "SKIPPED", "FAILED"]
    details: str


class AgenticHealingResponse(BaseModel):
    run_id: str
    project_id: str
    status: Literal[
        "RUNNING",
        "PENDING_APPROVAL",
        "SIMULATED",
        "COMPLETED",
        "DENIED",
        "FAILED",
    ]
    current_step: str
    steps: list[AgenticWorkflowStep]
    findings: list[str]
    evidence_warnings: list[str]
    root_cause_hypotheses: list[dict[str, Any]]
    proposed_action: RecoveryProposal | None = None
    approval_required: bool = False
    approval_status: Literal["NOT_REQUIRED", "PENDING", "APPROVED", "DENIED"] = "NOT_REQUIRED"
    recovery_result: dict[str, Any] | None = None
    verification: dict[str, Any] | None = None
    audit_log: list[str]
    simulation_mode: bool
    escalation_required: bool = False
