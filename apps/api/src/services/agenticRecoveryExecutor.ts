import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import type { InternalRecoveryExecutionInput } from "../validators/agenticHealing.validators.js";
import { monitoringService } from "./monitoring.service.js";
import { selfHealingEngine } from "./selfHealingEngine.js";

const allowedActions = new Set([
  "RESTART_CONTAINER",
  "ROLLBACK_DEPLOYMENT",
  "SCALE_SERVICE",
  "NOTIFY_ADMIN",
]);

export const agenticRecoveryExecutor = {
  async execute(input: InternalRecoveryExecutionInput) {
    if (input.simulation_mode !== env.AGENTIC_HEALING_SIMULATION_MODE) {
      throw new AppError(409, "HEALING_MODE_MISMATCH", "Requested execution mode does not match server policy.");
    }

    const event = await selfHealingEngine.getAgenticRun(input.project_id, input.run_id);
    const workflow = event.result?.agenticWorkflow;
    if (
      event.status !== "EXECUTING" ||
      !workflow ||
      workflow.approval_status !== "APPROVED" ||
      workflow.simulation_mode !== input.simulation_mode ||
      workflow.proposed_action?.action !== input.action.action ||
      !allowedActions.has(input.action.action)
    ) {
      throw new AppError(403, "HEALING_POLICY_DENIED", "The operation is not covered by an approved workflow.");
    }
    if (
      input.action.action === "SCALE_SERVICE" &&
      (input.action.desired_replicas === undefined ||
        input.action.desired_replicas === null ||
        input.action.desired_replicas > env.AGENTIC_HEALING_MAX_REPLICAS)
    ) {
      throw new AppError(403, "HEALING_POLICY_DENIED", "Requested replicas exceed the configured scaling limit.");
    }

    await selfHealingEngine.claimAgenticRecovery(
      input.project_id,
      input.run_id,
      input.action,
    );

    if (!env.AGENTIC_HEALING_SIMULATION_MODE) {
      throw new AppError(
        503,
        "RECOVERY_ADAPTER_UNAVAILABLE",
        "Live container, deployment, scaling, and notification adapters are not configured; no action was executed.",
      );
    }

    return {
      status: "SIMULATED" as const,
      executed: false,
      action: input.action.action,
      summary: "Simulation only; no recovery operation was executed.",
    };
  },

  async verify(projectId: string, runId: string) {
    const event = await selfHealingEngine.getAgenticRun(projectId, runId);
    const workflow = event.result?.agenticWorkflow;
    if (event.status !== "RECOVERY_EXECUTING" || workflow?.approval_status !== "APPROVED") {
      throw new AppError(403, "HEALING_POLICY_DENIED", "Verification is not associated with an approved run.");
    }
    const summary = await monitoringService.getHealthSummary(projectId);
    const health = summary.currentHealth;
    if (health.isMock) {
      return {
        status: "UNAVAILABLE" as const,
        recovered: false,
        is_mock: true,
        health_score: health.healthScore,
        summary: "Health data is mock telemetry; recovery cannot be verified.",
      };
    }

    const recovered = health.healthScore >= 70 && health.errorRate < 5;
    return {
      status: recovered ? "VERIFIED" as const : "NOT_RECOVERED" as const,
      recovered,
      is_mock: false,
      health_score: health.healthScore,
      error_rate: health.errorRate,
      summary: recovered
        ? "Observed health telemetry meets recovery thresholds."
        : "Observed health telemetry remains outside recovery thresholds.",
    };
  },
};
