import type { Request, Response } from "express";
import { ragIndexingService } from "../services/ragIndexing.service.js";
import { ragServiceClient } from "../integrations/ragService.client.js";
import { AppError } from "../utils/AppError.js";

export const ragController = {
  async indexProject(req: Request, res: Response) {
    if (!req.user) throw new AppError(401, "UNAUTHORIZED", "Authentication required");

    const projectId =
      typeof req.params.projectId === "string" ? req.params.projectId.trim() : "";
    if (!projectId) throw new AppError(400, "VALIDATION_ERROR", "projectId is required");

    const forceReindex = req.body?.forceReindex === true;

    const result = await ragIndexingService.indexProject(
      projectId,
      req.user.id,
      req.user.role,
      forceReindex,
    );

    res.status(200).json({ success: true, data: result });
  },

  async deleteIndex(req: Request, res: Response) {
    if (!req.user) throw new AppError(401, "UNAUTHORIZED", "Authentication required");

    const projectId =
      typeof req.params.projectId === "string" ? req.params.projectId.trim() : "";
    if (!projectId) throw new AppError(400, "VALIDATION_ERROR", "projectId is required");

    const result = await ragIndexingService.deleteProjectIndex(
      projectId,
      req.user.id,
      req.user.role,
    );

    res.status(200).json({ success: true, data: result });
  },

  async getIndexStatus(req: Request, res: Response) {
    if (!req.user) throw new AppError(401, "UNAUTHORIZED", "Authentication required");

    const projectId =
      typeof req.params.projectId === "string" ? req.params.projectId.trim() : "";
    if (!projectId) throw new AppError(400, "VALIDATION_ERROR", "projectId is required");

    // Ownership is checked inside ragIndexingService for write ops.
    // For status (read-only), we just proxy to the ai-service.
    const result = await ragServiceClient.getIndexStatus(projectId);
    res.status(200).json({ success: true, data: result });
  },
};
