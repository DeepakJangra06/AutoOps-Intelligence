import type { Request, Response } from "express";
import { agenticHealingService } from "../services/agenticHealing.service.js";
import { AppError } from "../utils/AppError.js";
import type {
  AgenticHealingApprovalInput,
  StartAgenticHealingInput,
} from "../validators/agenticHealing.validators.js";

function requireUser(req: Request) {
  if (!req.user) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required.");
  }
  return req.user;
}

export const agenticHealingController = {
  async list(req: Request, res: Response) {
    const user = requireUser(req);
    const { id } = req.params;
    if (!id) throw new AppError(400, "VALIDATION_ERROR", "Project ID is required.");
    const runs = await agenticHealingService.listRuns(user.id, user.role, id);
    res.json({ success: true, data: runs });
  },

  async start(req: Request, res: Response) {
    const user = requireUser(req);
    const { id } = req.params;
    if (!id) throw new AppError(400, "VALIDATION_ERROR", "Project ID is required.");
    const event = await agenticHealingService.startRun(
      user.id,
      user.role,
      id,
      req.body as StartAgenticHealingInput,
    );
    res.status(201).json({ success: true, data: event });
  },

  async decideApproval(req: Request, res: Response) {
    const user = requireUser(req);
    const { id, runId } = req.params;
    if (!id || !runId) {
      throw new AppError(400, "VALIDATION_ERROR", "Project and run IDs are required.");
    }
    const event = await agenticHealingService.decideApproval(
      user.id,
      user.role,
      id,
      runId,
      req.body as AgenticHealingApprovalInput,
    );
    res.json({ success: true, data: event });
  },
};
