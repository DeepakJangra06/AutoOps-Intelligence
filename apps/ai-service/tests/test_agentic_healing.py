from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.schemas.agentic_healing import (
    AgenticHealingApprovalRequest,
    AgenticHealingRequest,
)
from app.services.agentic_healing_workflow import AgenticHealingWorkflow


class WorkflowLLM:
    def __init__(self, action_response: str | None = None) -> None:
        self.action_response = action_response

    async def acomplete(self, *, system_prompt: str, user_prompt: str, json_mode: bool = False, **_: Any) -> str:
        if "Root Cause Analysis Agent" in system_prompt:
            return json.dumps(
                {
                    "hypotheses": [
                        {
                            "hypothesis": "The service may be restarting during startup.",
                            "supporting_evidence": [
                                "Observed container restart count at 4, above the 3 threshold."
                            ],
                            "confidence": 0.7,
                        }
                    ]
                }
            )
        if "Recovery Planning Agent" in system_prompt:
            return self.action_response or json.dumps(
                {
                    "action": "RESTART_CONTAINER",
                    "reason": "Repeated restarts indicate the affected service needs inspection.",
                    "target": "payments-api",
                }
            )
        raise AssertionError(f"Unexpected agent prompt: {system_prompt}")


def build_request(run_id: str, *, simulation_mode: bool = False) -> AgenticHealingRequest:
    return AgenticHealingRequest(
        run_id=run_id,
        project_id="project-1",
        requested_by="developer-1",
        requester_role="DEVELOPER",
        incident_summary="Payments API is failing readiness checks.",
        affected_service="payments-api",
        health={
            "healthScore": 35,
            "errorRate": 8,
            "containerRestarts": 4,
            "isMock": False,
        },
        metrics={"isMock": False, "http5xxErrorsTotal": 20},
        logs=["ERROR readiness probe failed"],
        deployments=[
            {
                "id": "deployment-stable",
                "status": "SUCCESS",
                "is_stable": True,
            }
        ],
        previous_incidents=[],
        evidence_warnings=[],
        simulation_mode=simulation_mode,
    )


def approval(run_id: str, *, approved: bool, role: str = "ADMIN") -> AgenticHealingApprovalRequest:
    return AgenticHealingApprovalRequest(
        approved=approved,
        approver_id="admin-1",
        approver_role=role,  # type: ignore[arg-type]
        reason="Test decision",
    )


@pytest.mark.asyncio
async def test_successful_approved_recovery_is_verified() -> None:
    executions: list[str] = []
    verifications: list[str] = []

    async def executor(state: dict[str, Any]) -> dict[str, Any]:
        executions.append(state["run_id"])
        return {"status": "SUCCEEDED", "executed": True, "summary": "Restart accepted"}

    async def verifier(state: dict[str, Any]) -> dict[str, Any]:
        verifications.append(state["run_id"])
        return {
            "status": "VERIFIED",
            "recovered": True,
            "is_mock": False,
            "summary": "Health returned to normal.",
        }

    workflow = AgenticHealingWorkflow(
        llm=WorkflowLLM(), recovery_executor=executor, health_verifier=verifier
    )
    pending = await workflow.start(build_request("successful-run"))

    assert pending.status == "PENDING_APPROVAL"
    assert pending.proposed_action is not None
    assert pending.approval_status == "PENDING"
    completed = await workflow.approve("successful-run", approval("successful-run", approved=True))

    assert completed.status == "COMPLETED"
    assert completed.recovery_result == {
        "status": "SUCCEEDED",
        "executed": True,
        "summary": "Restart accepted",
    }
    assert completed.verification is not None
    assert completed.verification["recovered"] is True
    assert executions == ["successful-run"]
    assert verifications == ["successful-run"]


@pytest.mark.asyncio
async def test_failed_recovery_escalates_and_does_not_continue_to_verification() -> None:
    verifications: list[str] = []

    async def executor(_: dict[str, Any]) -> dict[str, Any]:
        return {"status": "FAILED", "executed": False, "summary": "Adapter rejected action"}

    async def verifier(state: dict[str, Any]) -> dict[str, Any]:
        verifications.append(state["run_id"])
        return {"status": "VERIFIED", "recovered": True, "is_mock": False}

    workflow = AgenticHealingWorkflow(
        llm=WorkflowLLM(), recovery_executor=executor, health_verifier=verifier
    )
    await workflow.start(build_request("failed-run"))
    result = await workflow.approve("failed-run", approval("failed-run", approved=True))

    assert result.status == "FAILED"
    assert result.escalation_required is True
    assert verifications == []


@pytest.mark.asyncio
async def test_denied_approval_never_calls_recovery_executor() -> None:
    executions: list[str] = []

    async def executor(state: dict[str, Any]) -> dict[str, Any]:
        executions.append(state["run_id"])
        return {"status": "SUCCEEDED", "executed": True}

    workflow = AgenticHealingWorkflow(llm=WorkflowLLM(), recovery_executor=executor)
    await workflow.start(build_request("denied-run"))
    result = await workflow.approve("denied-run", approval("denied-run", approved=False))

    assert result.status == "DENIED"
    assert result.approval_status == "DENIED"
    assert result.escalation_required is True
    assert executions == []


@pytest.mark.asyncio
async def test_unsafe_recovery_action_is_denied_without_execution() -> None:
    executions: list[str] = []

    async def executor(state: dict[str, Any]) -> dict[str, Any]:
        executions.append(state["run_id"])
        return {"status": "SUCCEEDED", "executed": True}

    llm = WorkflowLLM(
        '{"action":"RUN_SHELL","reason":"run a command","target":"payments-api"}'
    )
    result = await AgenticHealingWorkflow(
        llm=llm, recovery_executor=executor
    ).start(build_request("unsafe-run"))

    assert result.status == "DENIED"
    assert result.proposed_action is None
    assert result.escalation_required is True
    assert executions == []


@pytest.mark.asyncio
async def test_mock_telemetry_cannot_authorize_live_recovery() -> None:
    executions: list[str] = []

    async def executor(state: dict[str, Any]) -> dict[str, Any]:
        executions.append(state["run_id"])
        return {"status": "SUCCEEDED", "executed": True}

    request = build_request("mock-live-run").model_copy(
        update={"health": {"healthScore": 35, "isMock": True}, "simulation_mode": False}
    )
    result = await AgenticHealingWorkflow(
        llm=WorkflowLLM(), recovery_executor=executor
    ).start(request)

    assert result.status == "DENIED"
    assert result.escalation_required is True
    assert executions == []


@pytest.mark.asyncio
async def test_simulation_is_the_default_and_reports_no_mutation() -> None:
    executions: list[str] = []

    async def executor(state: dict[str, Any]) -> dict[str, Any]:
        executions.append(state["run_id"])
        return {
            "status": "SIMULATED",
            "executed": False,
            "summary": "Simulation only; no recovery operation was executed.",
        }

    request_data = build_request("default-simulation").model_dump()
    request_data.pop("simulation_mode")
    request = AgenticHealingRequest.model_validate(request_data)
    workflow = AgenticHealingWorkflow(llm=WorkflowLLM(), recovery_executor=executor)
    pending = await workflow.start(request)
    result = await workflow.approve(
        "default-simulation",
        approval("default-simulation", approved=True),
    )

    assert request.simulation_mode is True
    assert pending.status == "PENDING_APPROVAL"
    assert result.status == "SIMULATED"
    assert result.recovery_result is not None
    assert result.recovery_result["executed"] is False
    assert result.verification is not None
    assert result.verification["status"] == "NOT_RUN"
    assert executions == ["default-simulation"]


def test_agentic_workflow_endpoint_rejects_missing_internal_token(client: TestClient) -> None:
    response = client.post(
        "/api/agentic-healing/runs",
        json={
            "run_id": "unauthorized-run",
            "project_id": "project-1",
            "requested_by": "developer-1",
            "requester_role": "DEVELOPER",
            "incident_summary": "Payments API is failing.",
            "affected_service": "payments-api",
        },
    )

    assert response.status_code == 401
