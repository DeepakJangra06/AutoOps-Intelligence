import type { Request, Response } from "express";
import type { GenerateInfrastructureOptions } from "@autoops/shared-types";
import { infrastructureGenerationService } from "../services/infrastructureGeneration.service.js";
import { AppError } from "../utils/AppError.js";
import type { GenerateInfrastructureInput } from "../validators/infrastructure.validators.js";

export const infrastructureController = {
  async generate(req: Request, res: Response) {
    const { projectId } = req.params;
    if (!projectId) {
      throw new AppError(400, "VALIDATION_ERROR", "Project id is required");
    }
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const record = await infrastructureGenerationService.generateInfrastructure(
      projectId,
      req.body as GenerateInfrastructureOptions & GenerateInfrastructureInput,
      req.user.id,
    );

    res.status(201).json({
      success: true,
      data: record,
    });
  },

  async generateAi(req: Request, res: Response) {
    const { projectId } = req.params;
    if (!projectId) {
      throw new AppError(400, "VALIDATION_ERROR", "Project id is required");
    }
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const record = await infrastructureGenerationService.generateAiInfrastructure(
      projectId,
      req.body as GenerateInfrastructureOptions & GenerateInfrastructureInput,
      req.user.id,
    );

    res.status(201).json({
      success: true,
      data: record,
    });
  },

  async getHistory(req: Request, res: Response) {
    const { projectId } = req.params;
    if (!projectId) {
      throw new AppError(400, "VALIDATION_ERROR", "Project id is required");
    }

    const history = await infrastructureGenerationService.getHistory(projectId);
    res.json({ success: true, data: history });
  },

  async getLatest(req: Request, res: Response) {
    const { projectId } = req.params;
    if (!projectId) {
      throw new AppError(400, "VALIDATION_ERROR", "Project id is required");
    }

    const latest = await infrastructureGenerationService.getLatest(projectId);
    res.json({ success: true, data: latest });
  },

  async getById(req: Request, res: Response) {
    const { generationId } = req.params;
    if (!generationId) {
      throw new AppError(400, "VALIDATION_ERROR", "Generation id is required");
    }

    const record = await infrastructureGenerationService.getById(generationId);
    res.json({ success: true, data: record });
  },
};
