import type { Request, Response } from "express";
import { monitoringService } from "../services/monitoring.service.js";
import { AppError } from "../utils/AppError.js";

export const monitoringController = {
  /**
   * GET /api/projects/:id/health
   * Returns current health score, summary, and status breakdown for a project.
   */
  async getHealth(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const summary = await monitoringService.getHealthSummary(id);

    res.json({
      success: true,
      data: summary,
    });
  },

  /**
   * GET /api/projects/:id/metrics
   * Returns Prometheus-compatible metrics in JSON format and raw Prometheus exposition text format.
   */
  async getMetrics(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const format = req.query.format as string | undefined;
    const metrics = await monitoringService.getMetrics(id);

    if (format === "prometheus" || format === "text") {
      res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
      return res.send(metrics.rawPrometheusText);
    }

    res.json({
      success: true,
      data: metrics,
    });
  },

  /**
   * GET /api/projects/:id/health-history
   * Returns time-series history of ApplicationHealth records for plotting charts.
   */
  async getHealthHistory(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const history = await monitoringService.getHealthHistory(id, limit);

    res.json({
      success: true,
      data: history,
    });
  },
};
