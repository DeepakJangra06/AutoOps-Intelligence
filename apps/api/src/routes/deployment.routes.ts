import { Router } from "express";
import { deploymentController } from "../controllers/deployment.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createDeploymentSchema,
  getDeploymentsQuerySchema,
} from "../validators/deployment.validators.js";

export const deploymentRouter = Router();

deploymentRouter.use(authenticate);

deploymentRouter.post(
  "/",
  authorize("ADMIN", "DEVELOPER"),
  validateRequest(createDeploymentSchema),
  asyncHandler(deploymentController.create),
);

deploymentRouter.get(
  "/",
  validateRequest(getDeploymentsQuerySchema, "query"),
  asyncHandler(deploymentController.list),
);

deploymentRouter.get(
  "/:id",
  asyncHandler(deploymentController.getById),
);

deploymentRouter.get(
  "/:id/risk",
  asyncHandler(deploymentController.getRisk),
);


import { rollbackController } from "../controllers/rollback.controller.js";

deploymentRouter.post(
  "/:id/approve",
  authorize("ADMIN", "DEVELOPER"),
  asyncHandler(deploymentController.approve),
);

deploymentRouter.post(
  "/:id/rollback",
  authorize("ADMIN", "DEVELOPER"),
  asyncHandler(deploymentController.rollback),
);

deploymentRouter.post(
  "/:id/auto-rollback",
  authorize("ADMIN", "DEVELOPER"),
  asyncHandler(rollbackController.autoRollback),
);

deploymentRouter.post(
  "/:id/mark-stable",
  authorize("ADMIN", "DEVELOPER"),
  asyncHandler(rollbackController.markStable),
);

