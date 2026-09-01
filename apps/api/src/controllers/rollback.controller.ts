import type { Request, Response } from "express";
import { rollbackEngine } from "../services/rollbackEngine.js";
import { deploymentService } from "../services/deployment.service.js";
import { AppError } from "../utils/AppError.js";
import type { RollbackTrigger } from "@autoops/shared-types";

export const rollbackController = {
  /**
   * POST /api/deployments/:id/auto-rollback
   * Triggers automated rollback workflow for a deployment with rollback loop guard.
   */
  async autoRollback(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }

    const deployment = await deploymentService.getDeploymentById(id);
    const trigger: RollbackTrigger = req.body?.trigger || "DEPLOYMENT_FAILURE";
    const reason = req.body?.reason || `Automatic rollback requested for deployment ${id} (${deployment.version})`;

    const result = await rollbackEngine.executeAutoRollback(
      deployment.projectId,
      deployment.id,
      trigger,
      reason,
    );

    res.json({
      success: true,
      data: result,
    });
  },

  /**
   * GET /api/projects/:id/rollbacks
   * Returns list of rollback events and audit logs for a project.
   */
  async getRollbacks(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Project ID is required");
    }

    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const events = await rollbackEngine.getRollbackHistory(id, limit);

    res.json({
      success: true,
      data: events,
    });
  },

  /**
   * POST /api/deployments/:id/mark-stable
   * Marks a deployment version as stable after post-deployment health verification.
   */
  async markStable(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }

    await rollbackEngine.markDeploymentStable(id);

    res.json({
      success: true,
      message: `Deployment ${id} has been marked as STABLE RELEASE.`,
    });
  },
};
