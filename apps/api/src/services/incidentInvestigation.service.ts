import type {
  ApplicationHealthRecord,
  IncidentDeploymentEvidence,
  IncidentEvidenceSnapshot,
  IncidentInvestigationReport,
  IncidentInvestigationRequest,
  RollbackEventRecord,
} from "@autoops/shared-types";
import { aiServiceClient } from "../integrations/aiService.client.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import { AppError } from "../utils/AppError.js";
import { monitoringService } from "./monitoring.service.js";
import { rollbackEngine } from "./rollbackEngine.js";

type PipelineStepEvidence = {
  name?: string;
  stepNumber?: number;
  status?: string;
  errorDetails?: string;
  logs?: string[];
};

type DeploymentRecordEvidence = {
  id: string;
  version: string;
  status: string;
  startedAt: Date;
  riskScore: number;
  failureReason: string | null;
  pipelineSteps: unknown;
};

export function detectIncidentAnomalies(
  health: ApplicationHealthRecord | null,
): string[] {
  if (!health) return [];

  const anomalies: string[] = [];
  if (health.errorRate >= 5) anomalies.push(`Error rate is elevated at ${health.errorRate}%.`);
  if (health.latency >= 1000) anomalies.push(`Response latency is elevated at ${health.latency} ms.`);
  if (health.cpuUsage >= 85) anomalies.push(`CPU utilization is high at ${health.cpuUsage}%.`);
  if (health.memoryUsage >= 90) anomalies.push(`Memory utilization is high at ${health.memoryUsage}%.`);
  if (health.containerRestarts >= 3) {
    anomalies.push(`Container restart count is high at ${health.containerRestarts}.`);
  }
  return anomalies;
}

function mapDeploymentEvidence(record: DeploymentRecordEvidence): IncidentDeploymentEvidence {
  const steps = Array.isArray(record.pipelineSteps)
    ? (record.pipelineSteps as PipelineStepEvidence[])
    : [];
  const failedSteps = steps
    .filter((step) => step.status === "FAILED" || Boolean(step.errorDetails))
    .map((step) => {
      const stepLabel = `Step ${step.stepNumber ?? "?"} ${step.name ?? "unknown"}`;
      const logs = (step.logs ?? []).slice(-5);
      return [stepLabel, step.errorDetails, ...logs].filter(Boolean).join(": ");
    });

  return {
    id: record.id,
    version: record.version,
    status: record.status,
    startedAt: record.startedAt.toISOString(),
    riskPercentage: record.riskScore,
    failureReason: record.failureReason,
    failedSteps,
  };
}

function mapRollbackEvent(event: RollbackEventRecord): Record<string, unknown> {
  return {
    id: event.id,
    trigger: event.trigger,
    status: event.status,
    createdAt: event.createdAt,
    failedDeploymentId: event.failedDeploymentId ?? null,
    result: event.result?.summary ?? null,
  };
}

function deploymentLogEvidence(deployments: IncidentDeploymentEvidence[]): string[] {
  return deployments
    .flatMap((deployment) =>
      deployment.failedSteps.map(
        (step) => `Deployment ${deployment.version} (${deployment.status}): ${step}`,
      ),
    )
    .slice(0, 50);
}

export class IncidentInvestigationService {
  async investigate(
    userId: string,
    userRole: string,
    input: IncidentInvestigationRequest,
  ): Promise<IncidentInvestigationReport> {
    const project = await projectRepository.findById(input.projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with id ${input.projectId} was not found.`);
    }
    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }

    const [healthResult, metricsResult, deploymentsResult, rollbacksResult] =
      await Promise.allSettled([
        monitoringService.getHealthSummary(project.id),
        monitoringService.getMetrics(project.id),
        deploymentRepository.findAll({ projectId: project.id }),
        rollbackEngine.getRollbackHistory(project.id, 20),
      ]);

    const warnings: string[] = [];
    const healthSummary =
      healthResult.status === "fulfilled" ? healthResult.value : null;
    const metrics = metricsResult.status === "fulfilled" ? metricsResult.value : null;
    const deployments =
      deploymentsResult.status === "fulfilled"
        ? (deploymentsResult.value as DeploymentRecordEvidence[])
        : [];
    const rollbacks =
      rollbacksResult.status === "fulfilled" ? rollbacksResult.value : [];

    if (healthResult.status === "rejected") {
      warnings.push("Current application health telemetry could not be collected.");
    }
    if (metricsResult.status === "rejected") {
      warnings.push("Prometheus-compatible metrics could not be collected.");
    }
    if (deploymentsResult.status === "rejected") {
      warnings.push("Deployment history is unavailable; database retrieval failed.");
    }
    if (rollbacksResult.status === "rejected") {
      warnings.push("Rollback history is unavailable.");
    }

    let deploymentRecords = deployments;
    if (input.deploymentId) {
      const selectedDeployment = deployments.find((item) => item.id === input.deploymentId);
      if (!selectedDeployment) {
        if (deploymentsResult.status === "rejected") {
          throw new AppError(503, "DEPLOYMENT_HISTORY_UNAVAILABLE", "Cannot verify the requested deployment.");
        }
        throw new AppError(404, "DEPLOYMENT_NOT_FOUND", "Deployment does not belong to this project or was not found.");
      }
      deploymentRecords = [
        selectedDeployment,
        ...deployments.filter((item) => item.id !== selectedDeployment.id),
      ];
    }

    const deploymentHistory = deploymentRecords.slice(0, 10).map(mapDeploymentEvidence);
    const previousIncidents = [
      ...deploymentHistory
        .filter((deployment) => ["FAILED", "ROLLED_BACK"].includes(deployment.status))
        .map((deployment) => ({
          type: "deployment",
          id: deployment.id,
          version: deployment.version,
          status: deployment.status,
          occurredAt: deployment.startedAt,
          summary: deployment.failureReason ?? `Deployment ${deployment.status.toLowerCase()}.`,
        })),
      ...rollbacks.map(mapRollbackEvent),
    ].slice(0, 20);

    const health: ApplicationHealthRecord | null = healthSummary?.currentHealth ?? null;
    const anomalies = detectIncidentAnomalies(health);
    const logs = [
      ...input.applicationLogs.map((line) => `Application log: ${line}`),
      ...deploymentLogEvidence(deploymentHistory),
    ].slice(0, 100);
    const observedSymptoms = [...new Set([...input.symptoms, ...anomalies])];
    const observedEvidence = [
      ...(health
        ? [
            `Health telemetry: score=${health.healthScore}, error_rate=${health.errorRate}%, latency=${health.latency}ms, cpu=${health.cpuUsage}%, memory=${health.memoryUsage}%, container_restarts=${health.containerRestarts}, captured_at=${health.timestamp}, is_mock=${health.isMock}.`,
          ]
        : []),
      ...(metrics
        ? [
            `Prometheus-compatible counters: requests=${metrics.requestCountTotal}, http_4xx=${metrics.http4xxErrorsTotal}, http_5xx=${metrics.http5xxErrorsTotal}, container_restarts=${metrics.containerRestartsTotal}, is_mock=${metrics.isMock}.`,
          ]
        : []),
      ...anomalies,
      ...logs,
      ...input.dockerContainerStatus.map((item) => `Operator-provided Docker status: ${item}`),
      ...input.kubernetesPodStatus.map((item) => `Operator-provided Kubernetes status: ${item}`),
      ...deploymentHistory.map(
        (deployment) =>
          `Deployment ${deployment.version}: status=${deployment.status}, started_at=${deployment.startedAt}, risk=${deployment.riskPercentage}%.`,
      ),
    ];

    const sourceAvailability: Record<string, string> = {
      prometheus:
        metrics && health
          ? metrics.isMock || health.isMock
            ? "available_mock_telemetry"
              : "available"
          : "unavailable",
      application_logs:
        input.applicationLogs.length > 0
          ? "operator_provided"
          : logs.length > 0
            ? "deployment_pipeline_logs"
            : "not_attached",
      docker:
        input.dockerContainerStatus.length > 0 ? "operator_provided" : "not_connected",
      kubernetes:
        input.kubernetesPodStatus.length > 0 ? "operator_provided" : "not_connected",
      deployment_history:
        deploymentsResult.status === "fulfilled" ? "available" : "unavailable",
      previous_incidents:
        deploymentsResult.status === "fulfilled" && rollbacksResult.status === "fulfilled"
          ? "available"
          : "partially_available",
    };

    if (!input.applicationLogs.length && !logs.length) {
      warnings.push("No application or deployment log evidence is available.");
    }
    if (!input.dockerContainerStatus.length) {
      warnings.push("Docker container status is not connected; no container state was inferred.");
    }
    if (!input.kubernetesPodStatus.length) {
      warnings.push("Kubernetes pod status is not connected; no pod state was inferred.");
    }
    if (health?.isMock || metrics?.isMock) {
      warnings.push("Some monitoring values are mock telemetry and should not be treated as production observations.");
    }

    const snapshot: IncidentEvidenceSnapshot = {
      projectId: project.id,
      projectName: project.name,
      incidentSummary: input.incidentSummary,
      affectedService: input.affectedService?.trim() || project.name,
      occurredAt: input.occurredAt ?? null,
      observedSymptoms,
      anomalies,
      metrics: {
        health: health
          ? {
              healthScore: health.healthScore,
              errorRate: health.errorRate,
              latencyMs: health.latency,
              cpuUsagePercent: health.cpuUsage,
              memoryUsagePercent: health.memoryUsage,
              containerRestarts: health.containerRestarts,
              isMock: health.isMock,
              timestamp: health.timestamp,
            }
          : null,
        prometheus: metrics
          ? {
              http4xxErrorsTotal: metrics.http4xxErrorsTotal,
              http5xxErrorsTotal: metrics.http5xxErrorsTotal,
              requestCountTotal: metrics.requestCountTotal,
              containerRestartsTotal: metrics.containerRestartsTotal,
              isMock: metrics.isMock,
            }
          : null,
      },
      logEvidence: logs,
      dockerContainerStatus: input.dockerContainerStatus,
      kubernetesPodStatus: input.kubernetesPodStatus,
      deploymentHistory,
      previousIncidents,
      sourceAvailability,
      warnings: [...new Set(warnings)],
    };

    const report = await aiServiceClient.investigateIncident({
      project_id: project.id,
      incident_summary: input.incidentSummary,
      affected_service: snapshot.affectedService,
      symptoms: observedSymptoms,
      observed_evidence: observedEvidence,
      metrics: { ...snapshot.metrics },
      log_evidence: logs,
      docker_container_status: input.dockerContainerStatus,
      kubernetes_pod_status: input.kubernetesPodStatus,
      deployment_history: deploymentHistory.map((deployment) => ({ ...deployment })),
      previous_incidents: previousIncidents.map((incident) => ({ ...incident })),
      source_availability: sourceAvailability,
      warnings: snapshot.warnings,
    });

    return {
      incidentSummary: report.incident_summary,
      severity: report.severity,
      affectedService: snapshot.affectedService,
      observedSymptoms: observedSymptoms,
      relevantLogEvidence: report.relevant_log_evidence,
      possibleRootCauses: report.possible_root_causes.map((cause) => ({
        hypothesis: cause.hypothesis,
        supportingEvidence: cause.supporting_evidence,
        confidence: cause.confidence,
        status: "hypothesis",
      })),
      confidence: report.confidence,
      uncertainty: report.uncertainty,
      recommendedRecoveryActions: report.recommended_recovery_actions,
      verificationSteps: report.verification_steps,
      evidence: snapshot,
      warnings: [...new Set([...snapshot.warnings, ...report.warnings])],
      model: report.model,
    };
  }
}

export const incidentInvestigationService = new IncidentInvestigationService();
