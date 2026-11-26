import { Router } from "express";
import { infrastructureController } from "../controllers/infrastructure.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { generateInfrastructureSchema } from "../validators/infrastructure.validators.js";

export const infrastructureRouter = Router({ mergeParams: true });

infrastructureRouter.use(authenticate);

infrastructureRouter.post(
  "/generate",
  authorize("ADMIN", "DEVELOPER"),
  validateRequest(generateInfrastructureSchema),
  asyncHandler(infrastructureController.generate),
);

infrastructureRouter.post(
  "/generate-ai",
  authorize("ADMIN", "DEVELOPER"),
  validateRequest(generateInfrastructureSchema),
  asyncHandler(infrastructureController.generateAi),
);

infrastructureRouter.get("/history", asyncHandler(infrastructureController.getHistory));
infrastructureRouter.get("/latest", asyncHandler(infrastructureController.getLatest));
infrastructureRouter.get(
  "/generations/:generationId",
  asyncHandler(infrastructureController.getById),
);
