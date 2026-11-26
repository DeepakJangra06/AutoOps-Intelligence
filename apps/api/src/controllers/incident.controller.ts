import type { Request, Response } from "express";
import { incidentInvestigationService } from "../services/incidentInvestigation.service.js";
import { AppError } from "../utils/AppError.js";
import type { InvestigateIncidentSchemaInput } from "../validators/incident.validators.js";

export const incidentController = {
  async investigate(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const report = await incidentInvestigationService.investigate(
      req.user.id,
      req.user.role,
      req.body as InvestigateIncidentSchemaInput,
    );

    res.status(200).json({ success: true, data: report });
  },
};
