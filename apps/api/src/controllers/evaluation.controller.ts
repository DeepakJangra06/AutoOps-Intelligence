import type { Request, Response } from "express";
import { evaluationResultsService } from "../services/evaluationResults.service.js";

export const evaluationController = {
  async listRuns(_req: Request, res: Response) {
    const runs = await evaluationResultsService.listRuns();
    res.status(200).json({ success: true, data: runs });
  },
};
