import type { Request, Response } from "express";
import { selfHealingEngine } from "../services/selfHealingEngine.js";
import { selfHealingRulesManager } from "../services/selfHealingRules.js";
import { monitoringService } from "../services/monitoring.service.js";
import { AppError } from "../utils/AppError.js";

export const healingController = {
  /**
   * POST /api/projects/:id/healing/evaluate
   * Evaluates current monitoring telemetry signals against rules and triggers remediation events.
   */
  async evaluate(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    // Ingest telemetry payload from body or read latest monitoring record
    let telemetry = req.body;
    if (!telemetry || typeof telemetry.errorRate !== "number") {
      const summary = await monitoringService.getHealthSummary(id);
      telemetry = {
        deploymentId: summary.currentHealth.deploymentId ?? undefined,
        errorRate: summary.currentHealth.errorRate,
        latency: summary.currentHealth.latency,
        cpuUsage: summary.currentHealth.cpuUsage,
        memoryUsage: summary.currentHealth.memoryUsage,
        containerRestarts: summary.currentHealth.containerRestarts,
        healthScore: summary.currentHealth.healthScore,
      };
    }

    const evaluation = await selfHealingEngine.evaluateAndRemediate(id, telemetry);

    res.json({
      success: true,
      data: evaluation,
    });
  },

  /**
   * GET /api/projects/:id/healing/events
   * Returns list of self-healing audit log events for a project.
   */
  async getEvents(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const events = await selfHealingEngine.getEvents(id, limit);

    res.json({
      success: true,
      data: events,
    });
  },

  /**
   * GET /api/projects/:id/healing/rules
   * Returns configurable rules set for a project.
   */
  async getRules(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const rules = selfHealingRulesManager.getRules(id);

    res.json({
      success: true,
      data: rules,
    });
  },

  /**
   * PUT /api/projects/:id/healing/rules
   * Updates configurable rules and thresholds for a project.
   */
  async updateRules(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }
    if (!Array.isArray(req.body)) {
      throw new AppError(400, "VALIDATION_ERROR", "Rules must be an array of rule configs.");
    }

    const updated = selfHealingRulesManager.updateRules(id, req.body);

    res.json({
      success: true,
      data: updated,
    });
  },
};
