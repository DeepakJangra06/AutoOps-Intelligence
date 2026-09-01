import type { Request, Response } from "express";
import type { DeploymentStatus } from "@autoops/shared-types";
import { deploymentService } from "../services/deployment.service.js";
import { AppError } from "../utils/AppError.js";
import type { CreateDeploymentSchemaInput } from "../validators/deployment.validators.js";

export const deploymentController = {
  async create(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const deployment = await deploymentService.createDeployment(
      req.body as CreateDeploymentSchemaInput,
      req.user.id,
    );

    res.status(201).json({
      success: true,
      data: deployment,
    });
  },

  async list(req: Request, res: Response) {
    const projectId = req.query.projectId as string | undefined;
    const status = req.query.status as DeploymentStatus | undefined;

    const deployments = await deploymentService.getDeployments({ projectId, status });

    res.json({
      success: true,
      data: deployments,
    });
  },

  async getById(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }

    const deployment = await deploymentService.getDeploymentById(id);

    res.json({
      success: true,
      data: deployment,
    });
  },

  async getRisk(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }

    const riskDetails = await deploymentService.getDeploymentRisk(id);

    res.json({
      success: true,
      data: riskDetails,
    });
  },

  async approve(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const deployment = await deploymentService.approveDeployment(id, req.user.id);

    res.json({
      success: true,
      data: deployment,
    });
  },

  async rollback(req: Request, res: Response) {
    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Deployment ID is required");
    }
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const result = await deploymentService.rollbackDeployment(id, req.user.id);

    res.json({
      success: true,
      data: result.deployment,
      message: result.message,
    });
  },
};

