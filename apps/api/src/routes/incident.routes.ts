import { Router } from "express";
import { incidentController } from "../controllers/incident.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { investigateIncidentSchema } from "../validators/incident.validators.js";

export const incidentRouter = Router();

incidentRouter.use(authenticate);
incidentRouter.post(
  "/investigate",
  validateRequest(investigateIncidentSchema),
  asyncHandler(incidentController.investigate),
);
