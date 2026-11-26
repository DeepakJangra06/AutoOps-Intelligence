import type {
  AgenticHealingWorkflowSnapshot,
  HealingAction,
  HealingTriggerType,
  SelfHealingEvaluationResult,
  SelfHealingEventRecord,
} from "@autoops/shared-types";
import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { selfHealingRulesManager } from "./selfHealingRules.js";
import { AppError } from "../utils/AppError.js";

function workflowJson(workflow: AgenticHealingWorkflowSnapshot): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(workflow)) as Prisma.InputJsonValue;
}

export class SelfHealingEngine {
  private safeSimulationMode: boolean = true;
  private memoryEvents: SelfHealingEventRecord[] = [];

  constructor(safeMode: boolean = true) {
    this.safeSimulationMode = safeMode;
  }

  /**
   * Receives telemetry signals, evaluates active rules, deduplicates actions, creates SelfHealingEvents,
   * and executes corrective actions in Safe Simulation Mode with audit logging.
   */
  async evaluateAndRemediate(
    projectId: string,
    telemetry: {
      deploymentId?: string;
      errorRate: number;
      latency: number;
      cpuUsage: number;
      memoryUsage: number;
      containerRestarts: number;
      healthScore: number;
    },
  ): Promise<SelfHealingEvaluationResult> {
    const rules = selfHealingRulesManager.getRules(projectId);
    const triggeredEvents: SelfHealingEventRecord[] = [];

    for (const rule of rules) {
      if (!rule.enabled) continue;

      const triggerValue = this.extractMetricValue(rule.triggerType, telemetry);
      const isViolated = selfHealingRulesManager.evaluateCondition(
        triggerValue,
        rule.comparator,
        rule.threshold,
      );

      if (!isViolated) continue;

      // 3. Deduplication Check (Idempotency Guard)
      const isDuplicate = await this.checkDuplicateCooldown(
        projectId,
        rule.action,
        rule.cooldownSeconds,
      );

      if (isDuplicate) {
        const skippedEvent = await this.recordEvent({
          projectId,
          deploymentId: telemetry.deploymentId ?? null,
          triggerType: rule.triggerType,
          triggerValue,
          threshold: rule.threshold,
          action: rule.action,
          status: "SKIPPED",
          result: {
            summary: `Skipped duplicate action ${rule.action} within ${rule.cooldownSeconds}s cooldown window (Idempotency Guard).`,
            mode: "SAFE_SIMULATION",
            auditLog: [
              `Rule '${rule.name}' triggered at value ${triggerValue} (Threshold: ${rule.threshold}).`,
              `Action '${rule.action}' deduplicated: previous action executed within ${rule.cooldownSeconds}s window.`,
            ],
            skippedReason: `DUPLICATE_ACTION_COOLDOWN_${rule.cooldownSeconds}S`,
          },
        });
        triggeredEvents.push(skippedEvent);
        continue;
      }

      // 4. Create and execute Self-Healing Event
      const eventRecord = await this.executeSelfHealingAction(
        projectId,
        telemetry.deploymentId ?? null,
        rule.triggerType,
        triggerValue,
        rule.threshold,
        rule.action,
        rule.name,
      );

      triggeredEvents.push(eventRecord);
    }

    return {
      projectId,
      evaluatedRulesCount: rules.length,
      triggeredEvents,
      isSafeMode: this.safeSimulationMode,
    };
  }

  /**
   * Retrieves self-healing event history for audit logs.
   */
  async getEvents(projectId: string, limit: number = 20): Promise<SelfHealingEventRecord[]> {
    try {
      const records = await prisma.selfHealingEvent.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        take: limit,
      });

      const mapped = records.map((r) => this.mapToEventRecord(r));
      return mapped.length > 0
        ? mapped
        : this.memoryEvents.filter((e) => e.projectId === projectId).slice(0, limit);
    } catch {
      return this.memoryEvents
        .filter((e) => e.projectId === projectId)
        .reverse()
        .slice(0, limit);
    }
  }

  async recordAgenticRun(input: {
    projectId: string;
    triggerValue: number;
    status: SelfHealingEventRecord["status"];
    action: HealingAction;
    workflow: AgenticHealingWorkflowSnapshot;
    auditLog: string[];
  }): Promise<SelfHealingEventRecord> {
    try {
      const created = await prisma.selfHealingEvent.create({
        data: {
          id: input.workflow.run_id,
          projectId: input.projectId,
          deploymentId: null,
          triggerType: "HEALTH_SCORE",
          triggerValue: input.triggerValue,
          threshold: 0,
          action: input.action,
          status: input.status,
          result: {
            summary: `Agentic healing workflow ${input.workflow.status.toLowerCase()}.`,
            mode: input.workflow.simulation_mode ? "SAFE_SIMULATION" : "PRODUCTION",
            auditLog: input.auditLog,
            agenticWorkflow: workflowJson(input.workflow),
          },
          completedAt: ["SIMULATED", "COMPLETED", "DENIED", "FAILED"].includes(input.status)
            ? new Date()
            : null,
        },
      });
      return this.mapToEventRecord(created);
    } catch {
      throw new AppError(
        503,
        "HEALING_AUDIT_UNAVAILABLE",
        "Agentic healing was stopped because its audit record could not be persisted.",
      );
    }
  }

  async updateAgenticRun(input: {
    projectId: string;
    runId: string;
    status: SelfHealingEventRecord["status"];
    action: HealingAction;
    workflow: AgenticHealingWorkflowSnapshot;
    auditLog: string[];
  }): Promise<SelfHealingEventRecord> {
    try {
      const existing = await prisma.selfHealingEvent.findFirst({
        where: { id: input.runId, projectId: input.projectId },
      });
      if (!existing) {
        throw new AppError(404, "HEALING_RUN_NOT_FOUND", "Agentic healing run was not found.");
      }

      const created = await prisma.selfHealingEvent.update({
        where: { id: input.runId },
        data: {
          action: input.action,
          status: input.status,
          result: {
            summary: `Agentic healing workflow ${input.workflow.status.toLowerCase()}.`,
            mode: input.workflow.simulation_mode ? "SAFE_SIMULATION" : "PRODUCTION",
            auditLog: input.auditLog,
            agenticWorkflow: workflowJson(input.workflow),
          },
          completedAt: ["SIMULATED", "COMPLETED", "DENIED", "FAILED"].includes(input.status)
            ? new Date()
            : null,
        },
      });
      return this.mapToEventRecord(created);
    } catch (error: unknown) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        503,
        "HEALING_AUDIT_UNAVAILABLE",
        "Agentic healing was stopped because its audit record could not be updated.",
      );
    }
  }

  async getAgenticRun(projectId: string, runId: string): Promise<SelfHealingEventRecord> {
    try {
      const record = await prisma.selfHealingEvent.findFirst({
        where: { id: runId, projectId },
      });
      if (!record || !record.result || typeof record.result !== "object" || Array.isArray(record.result)) {
        throw new AppError(404, "HEALING_RUN_NOT_FOUND", "Agentic healing run was not found.");
      }
      const result = record.result as Record<string, unknown>;
      if (!result.agenticWorkflow) {
        throw new AppError(404, "HEALING_RUN_NOT_FOUND", "Agentic healing run was not found.");
      }
      return this.mapToEventRecord(record);
    } catch (error: unknown) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        503,
        "HEALING_AUDIT_UNAVAILABLE",
        "Agentic healing history could not be read.",
      );
    }
  }

  async claimAgenticRecovery(
    projectId: string,
    runId: string,
    action: {
      action: string;
      reason: string;
      target?: string | null;
      desired_replicas?: number | null;
    },
  ): Promise<void> {
    const event = await this.getAgenticRun(projectId, runId);
    const workflow = event.result?.agenticWorkflow;
    const proposal = workflow?.proposed_action;
    if (
      event.status !== "EXECUTING" ||
      workflow?.approval_status !== "APPROVED" ||
      !proposal ||
      proposal.action !== action.action ||
      proposal.reason !== action.reason ||
      (proposal.target ?? null) !== (action.target ?? null) ||
      (proposal.desired_replicas ?? null) !== (action.desired_replicas ?? null)
    ) {
      throw new AppError(403, "HEALING_POLICY_DENIED", "The operation is not covered by an approved workflow.");
    }

    try {
      const claimed = await prisma.selfHealingEvent.updateMany({
        where: { id: runId, projectId, status: "EXECUTING" },
        data: { status: "RECOVERY_EXECUTING" },
      });
      if (claimed.count !== 1) {
        throw new AppError(409, "HEALING_ACTION_ALREADY_CLAIMED", "This recovery action has already been claimed.");
      }
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, "HEALING_AUDIT_UNAVAILABLE", "Recovery could not be claimed in the audit store.");
    }
  }

  /**
   * Executes remediation action in Safe Simulation Mode and logs audit trail.
   */
  private async executeSelfHealingAction(
    projectId: string,
    deploymentId: string | null,
    triggerType: HealingTriggerType,
    triggerValue: number,
    threshold: number,
    action: HealingAction,
    ruleName: string,
  ): Promise<SelfHealingEventRecord> {
    const timestamp = new Date().toISOString();
    const auditLog: string[] = [
      `[${timestamp}] Self-Healing Decision Engine triggered by rule '${ruleName}'.`,
      `[${timestamp}] Metric Signal: ${triggerType} = ${triggerValue} (Threshold: ${threshold}).`,
      `[${timestamp}] Evaluating target action: ${action}.`,
    ];

    let summary = "";

    if (this.safeSimulationMode) {
      auditLog.push(`[${timestamp}] [SAFE SIMULATION MODE] Production execution bypassed for local development.`);

      switch (action) {
        case "RESTART_CONTAINER":
          summary = `[SAFE SIMULATION MODE] Simulated Kubernetes pod restart for deployment ${deploymentId || "latest"}.`;
          auditLog.push(`[${timestamp}] Simulated command: kubectl rollout restart deployment --namespace=production`);
          break;
        case "ROLLBACK_DEPLOYMENT":
          summary = `[SAFE SIMULATION MODE] Simulated rollback to previous revision for deployment ${deploymentId || "latest"}.`;
          auditLog.push(`[${timestamp}] Simulated command: kubectl rollout undo deployment --namespace=production`);
          break;
        case "SCALE_UP":
          summary = `[SAFE SIMULATION MODE] Simulated scaling deployment replicas count from 2 to 4.`;
          auditLog.push(`[${timestamp}] Simulated command: kubectl scale deployment --replicas=4 --namespace=production`);
          break;
        case "SCALE_DOWN":
          summary = `[SAFE SIMULATION MODE] Simulated scaling deployment replicas count from 4 to 2.`;
          auditLog.push(`[${timestamp}] Simulated command: kubectl scale deployment --replicas=2 --namespace=production`);
          break;
        case "MARK_DEPLOYMENT_UNHEALTHY":
          summary = `[SAFE SIMULATION MODE] Marked deployment status as UNHEALTHY in monitoring registry.`;
          auditLog.push(`[${timestamp}] Simulated health status update to UNHEALTHY.`);
          break;
        case "REQUIRE_MANUAL_INTERVENTION":
          summary = `[SAFE SIMULATION MODE] Created high-priority incident alert requiring developer manual intervention.`;
          auditLog.push(`[${timestamp}] Dispatched PagerDuty/Slack incident notification.`);
          break;
      }
      auditLog.push(`[${timestamp}] Audit trail recorded cleanly. Unique Event ID generated.`);
    }

    return this.recordEvent({
      projectId,
      deploymentId,
      triggerType,
      triggerValue,
      threshold,
      action,
      status: "COMPLETED",
      result: {
        summary,
        mode: "SAFE_SIMULATION",
        auditLog,
      },
    });
  }

  private extractMetricValue(
    triggerType: HealingTriggerType,
    telemetry: {
      errorRate: number;
      latency: number;
      cpuUsage: number;
      memoryUsage: number;
      containerRestarts: number;
      healthScore: number;
    },
  ): number {
    switch (triggerType) {
      case "ERROR_RATE":
        return telemetry.errorRate;
      case "CONTAINER_RESTARTS":
        return telemetry.containerRestarts;
      case "CPU_USAGE":
        return telemetry.cpuUsage;
      case "HEALTH_SCORE":
        return telemetry.healthScore;
      case "MEMORY_USAGE":
        return telemetry.memoryUsage;
      default:
        return 0;
    }
  }

  private async checkDuplicateCooldown(
    projectId: string,
    action: HealingAction,
    cooldownSeconds: number,
  ): Promise<boolean> {
    const cooldownCutoff = Date.now() - cooldownSeconds * 1000;

    const memDuplicate = this.memoryEvents.find(
      (e) =>
        e.projectId === projectId &&
        e.action === action &&
        ["COMPLETED", "EXECUTING"].includes(e.status) &&
        new Date(e.createdAt).getTime() >= cooldownCutoff,
    );
    if (memDuplicate) return true;

    try {
      const recentEvent = await prisma.selfHealingEvent.findFirst({
        where: {
          projectId,
          action,
          status: { in: ["COMPLETED", "EXECUTING"] },
          createdAt: { gte: new Date(cooldownCutoff) },
        },
      });
      return !!recentEvent;
    } catch {
      return false;
    }
  }

  private async recordEvent(data: {
    projectId: string;
    deploymentId: string | null;
    triggerType: string;
    triggerValue: number;
    threshold: number;
    action: string;
    status: string;
    result: Record<string, unknown>;
  }): Promise<SelfHealingEventRecord> {
    const memRecord: SelfHealingEventRecord = {
      id: `heal-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      projectId: data.projectId,
      deploymentId: data.deploymentId,
      triggerType: data.triggerType as HealingTriggerType,
      triggerValue: data.triggerValue,
      threshold: data.threshold,
      action: data.action as HealingAction,
      status: data.status as never,
      result: data.result as never,
      createdAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    try {
      const created = await prisma.selfHealingEvent.create({
        data: {
          projectId: data.projectId,
          deploymentId: data.deploymentId,
          triggerType: data.triggerType,
          triggerValue: data.triggerValue,
          threshold: data.threshold,
          action: data.action,
          status: data.status,
          result: data.result as never,
          completedAt: new Date(),
        },
      });
      const dbMapped = this.mapToEventRecord(created);
      this.memoryEvents.push(dbMapped);
      return dbMapped;
    } catch {
      // Memory fallback if DB unavailable
      this.memoryEvents.push(memRecord);
      return memRecord;
    }
  }


  private mapToEventRecord(dbRecord: {
    id: string;
    projectId: string;
    deploymentId: string | null;
    triggerType: string;
    triggerValue: number;
    threshold: number;
    action: string;
    status: string;
    result: unknown;
    createdAt: Date;
    completedAt: Date | null;
  }): SelfHealingEventRecord {
    return {
      id: dbRecord.id,
      projectId: dbRecord.projectId,
      deploymentId: dbRecord.deploymentId,
      triggerType: dbRecord.triggerType as HealingTriggerType,
      triggerValue: dbRecord.triggerValue,
      threshold: dbRecord.threshold,
      action: dbRecord.action as HealingAction,
      status: dbRecord.status as never,
      result: (dbRecord.result as unknown as SelfHealingEventRecord["result"]) || null,
      createdAt: dbRecord.createdAt.toISOString(),
      completedAt: dbRecord.completedAt ? dbRecord.completedAt.toISOString() : null,
    };
  }
}

export const selfHealingEngine = new SelfHealingEngine(true);
