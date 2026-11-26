import { randomUUID } from "node:crypto";
import type {
  AgenticHealingWorkflowSnapshot,
  HealingAction,
  SelfHealingEventRecord,
} from "@autoops/shared-types";
import { env } from "../config/env.js";
import { aiServiceClient } from "../integrations/aiService.client.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import type { AiAgenticHealingResponse } from "../integrations/aiService.client.js";
import type { AgenticHealingApprovalInput, StartAgenticHealingInput } from "../validators/agenticHealing.validators.js";
import { AppError } from "../utils/AppError.js";
import { monitoringService } from "./monitoring.service.js";
import { rollbackEngine } from "./rollbackEngine.js";
import { selfHealingEngine } from "./selfHealingEngine.js";

type PipelineStep = {
  status?: string;
  errorDetails?: string;
  stepNumber?: number;
  name?: string;
  logs?: string[];
};

function mapStatus(status: AiAgenticHealingResponse["status"]): SelfHealingEventRecord["status"] {
  if (status === "RUNNING") return "EXECUTING";
  return status;
}

function mapAction(action: AiAgenticHealingResponse["proposed_action"]): HealingAction {
  return action?.action ?? "REQUIRE_MANUAL_INTERVENTION";
}

function projectDeploymentLogs(deployments: Awaited<ReturnType<typeof deploymentRepository.findAll>>) {
  return deployments.flatMap((deployment) => {
    const steps = Array.isArray(deployment.pipelineSteps)
      ? deployment.pipelineSteps as PipelineStep[]
      : [];
    return steps
      .filter((step) => step.status === "FAILED" || Boolean(step.errorDetails))
      .flatMap((step) => [
        `Deployment ${deployment.version}, step ${step.stepNumber ?? "?"} ${step.name ?? "unknown"}: ${
          step.errorDetails ?? ""
        }`,
        ...(step.logs ?? []).slice(-3),
      ]);
  }).slice(0, 100);
}

function makeInitialWorkflow(
  runId: string,
  projectId: string,
  simulationMode: boolean,
): AgenticHealingWorkflowSnapshot {
  return {
    run_id: runId,
    project_id: projectId,
    status: "RUNNING",
    current_step: "monitoring_agent",
    steps: [],
    findings: [],
    evidence_warnings: [],
    root_cause_hypotheses: [],
    proposed_action: null,
    approval_required: false,
    approval_status: "NOT_REQUIRED",
    recovery_result: null,
    verification: null,
    audit_log: ["Monitoring Agent received the authenticated incident alert."],
    simulation_mode: simulationMode,
    escalation_required: false,
  };
}

function failedWorkflow(
  workflow: AgenticHealingWorkflowSnapshot,
  reason: string,
): AgenticHealingWorkflowSnapshot {
  return {
    ...workflow,
    status: "FAILED",
    current_step: "incident_reporter",
    escalation_required: true,
    audit_log: [...workflow.audit_log, reason],
    steps: [
      ...workflow.steps,
      { name: "Incident Reporter", status: "FAILED", details: reason },
    ],
  };
}

export class AgenticHealingService {
  async listRuns(userId: string, userRole: string, projectId: string) {
    await this.requireProjectAccess(userId, userRole, projectId);
    const events = await selfHealingEngine.getEvents(projectId, 100);
    return events.filter((event) => Boolean(event.result?.agenticWorkflow));
  }

  async startRun(
    userId: string,
    userRole: string,
    projectId: string,
    input: StartAgenticHealingInput,
  ): Promise<SelfHealingEventRecord> {
    const project = await this.requireProjectAccess(userId, userRole, projectId);
    if (userRole !== "ADMIN" && userRole !== "DEVELOPER") {
      throw new AppError(403, "FORBIDDEN", "Only administrators and developers can start recovery workflows.");
    }
    const requesterRole = userRole === "ADMIN" ? "ADMIN" : "DEVELOPER";

    const [healthResult, metricsResult, deploymentsResult, rollbacksResult] =
      await Promise.allSettled([
        monitoringService.getHealthSummary(projectId),
        monitoringService.getMetrics(projectId),
        deploymentRepository.findAll({ projectId }),
        rollbackEngine.getRollbackHistory(projectId, 20),
      ]);
    const warnings: string[] = [];
    const health = healthResult.status === "fulfilled" ? healthResult.value.currentHealth : null;
    const metrics = metricsResult.status === "fulfilled" ? metricsResult.value : null;
    const deployments = deploymentsResult.status === "fulfilled" ? deploymentsResult.value : [];
    const rollbacks = rollbacksResult.status === "fulfilled" ? rollbacksResult.value : [];

    if (healthResult.status === "rejected") warnings.push("Health telemetry collection failed.");
    if (metricsResult.status === "rejected") warnings.push("Prometheus metrics collection failed.");
    if (deploymentsResult.status === "rejected") warnings.push("Deployment history collection failed.");
    if (rollbacksResult.status === "rejected") warnings.push("Rollback history collection failed.");
    if (health?.isMock || metrics?.isMock) {
      warnings.push("Monitoring evidence includes mock telemetry; it must not authorize live action.");
    }

    const recentIncidents = [
      ...deployments
        .filter((deployment) => ["FAILED", "ROLLED_BACK"].includes(deployment.status))
        .map((deployment) => ({
          id: deployment.id,
          type: "deployment",
          status: deployment.status,
          version: deployment.version,
          failure_reason: deployment.failureReason,
        })),
      ...rollbacks.map((event) => ({
        id: event.id,
        type: "rollback",
        status: event.status,
        trigger: event.trigger,
      })),
    ].slice(0, 20);
    const logs = [
      ...input.applicationLogs.map((line) => `Application log: ${line}`),
      ...projectDeploymentLogs(deployments),
    ].slice(0, 100);
    const deploymentEvidence = deployments.slice(0, 20).map((deployment) => ({
      id: deployment.id,
      version: deployment.version,
      status: deployment.status,
      is_stable: deployment.isStable,
      started_at: deployment.startedAt.toISOString(),
      failure_reason: deployment.failureReason,
    }));

    const runId = randomUUID();
    const workflow = makeInitialWorkflow(runId, projectId, env.AGENTIC_HEALING_SIMULATION_MODE);
    await selfHealingEngine.recordAgenticRun({
      projectId,
      triggerValue: health?.healthScore ?? 0,
      status: "EXECUTING",
      action: "REQUIRE_MANUAL_INTERVENTION",
      workflow,
      auditLog: workflow.audit_log,
    });

    try {
      const response = await aiServiceClient.startAgenticHealing({
        run_id: runId,
        project_id: projectId,
        requested_by: userId,
        requester_role: requesterRole,
        incident_summary: input.incidentSummary,
        affected_service: input.affectedService?.trim() || project.name,
        health: health
          ? {
              healthScore: health.healthScore,
              errorRate: health.errorRate,
              latency: health.latency,
              cpuUsage: health.cpuUsage,
              memoryUsage: health.memoryUsage,
              containerRestarts: health.containerRestarts,
              isMock: health.isMock,
              timestamp: health.timestamp,
            }
          : {},
        metrics: metrics
          ? {
              cpuUsageRatio: metrics.cpuUsageRatio,
              memoryUsagePercent: metrics.memoryUsagePercent,
              requestCountTotal: metrics.requestCountTotal,
              responseLatencyMs: metrics.responseLatencyMs,
              http4xxErrorsTotal: metrics.http4xxErrorsTotal,
              http5xxErrorsTotal: metrics.http5xxErrorsTotal,
              containerRestartsTotal: metrics.containerRestartsTotal,
              isMock: metrics.isMock,
            }
          : {},
        logs,
        deployments: deploymentEvidence,
        previous_incidents: recentIncidents,
        evidence_warnings: warnings,
        simulation_mode: env.AGENTIC_HEALING_SIMULATION_MODE,
        max_replicas: env.AGENTIC_HEALING_MAX_REPLICAS,
      });
      return selfHealingEngine.updateAgenticRun({
        projectId,
        runId,
        status: mapStatus(response.status),
        action: mapAction(response.proposed_action),
        workflow: response,
        auditLog: response.audit_log,
      });
    } catch (error: unknown) {
      const failed = failedWorkflow(
        workflow,
        "Workflow startup failed before a recovery action could be executed; administrator review is required.",
      );
      await selfHealingEngine.updateAgenticRun({
        projectId,
        runId,
        status: "FAILED",
        action: "REQUIRE_MANUAL_INTERVENTION",
        workflow: failed,
        auditLog: failed.audit_log,
      });
      if (error instanceof AppError) throw error;
      throw new AppError(502, "AGENTIC_WORKFLOW_FAILED", "Agentic healing workflow could not be started.");
    }
  }

  async decideApproval(
    userId: string,
    userRole: string,
    projectId: string,
    runId: string,
    input: AgenticHealingApprovalInput,
  ): Promise<SelfHealingEventRecord> {
    if (userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "Administrator approval is required for recovery actions.");
    }
    const existing = await selfHealingEngine.getAgenticRun(projectId, runId);
    const workflow = existing.result?.agenticWorkflow;
    if (existing.status !== "PENDING_APPROVAL" || workflow?.approval_status !== "PENDING") {
      throw new AppError(409, "INVALID_APPROVAL_STATE", "This workflow is not waiting for approval.");
    }

    const executingWorkflow: AgenticHealingWorkflowSnapshot = {
      ...workflow,
      status: "RUNNING",
      current_step: input.approved ? "approval_node" : "incident_reporter",
      approval_status: input.approved ? "APPROVED" : "DENIED",
      audit_log: [
        ...workflow.audit_log,
        `${input.approved ? "Approval granted" : "Approval denied"} by administrator ${userId}.`,
        ...(input.reason ? [`Approval note: ${input.reason}`] : []),
      ],
    };
    await selfHealingEngine.updateAgenticRun({
      projectId,
      runId,
      status: "EXECUTING",
      action: mapAction(workflow.proposed_action),
      workflow: executingWorkflow,
      auditLog: executingWorkflow.audit_log,
    });

    try {
      const response = await aiServiceClient.decideAgenticHealingApproval(runId, {
        approved: input.approved,
        approver_id: userId,
        approver_role: "ADMIN",
        reason: input.reason,
      });
      return selfHealingEngine.updateAgenticRun({
        projectId,
        runId,
        status: mapStatus(response.status),
        action: mapAction(response.proposed_action),
        workflow: response,
        auditLog: response.audit_log,
      });
    } catch (error: unknown) {
      const failed = failedWorkflow(
        executingWorkflow,
        "Approval could not be completed because the workflow service was unavailable; recovery was stopped.",
      );
      await selfHealingEngine.updateAgenticRun({
        projectId,
        runId,
        status: "FAILED",
        action: mapAction(workflow.proposed_action),
        workflow: failed,
        auditLog: failed.audit_log,
      });
      if (error instanceof AppError) throw error;
      throw new AppError(503, "AGENTIC_WORKFLOW_UNAVAILABLE", "Workflow could not resume; recovery was stopped.");
    }
  }

  private async requireProjectAccess(userId: string, userRole: string, projectId: string) {
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with id ${projectId} was not found.`);
    }
    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }
    return project;
  }
}

export const agenticHealingService = new AgenticHealingService();
