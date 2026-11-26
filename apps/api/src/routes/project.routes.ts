import { Router } from "express";
import { projectController } from "../controllers/project.controller.js";
import { infrastructureRouter } from "./infrastructure.routes.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateRequest } from "../middleware/validate.js";
import { createProjectSchema } from "../validators/project.validators.js";

import { monitoringController } from "../controllers/monitoring.controller.js";
import { asyncHandler } from "../utils/asyncHandler.js";

import { healingController } from "../controllers/healing.controller.js";
import { agenticHealingRouter } from "./agenticHealing.routes.js";

export const projectRouter = Router();

projectRouter.use(authenticate);

projectRouter.post("/", validateRequest(createProjectSchema), projectController.create);
projectRouter.get("/", projectController.list);
projectRouter.get("/:id", projectController.getById);
projectRouter.post("/:id/analyze", projectController.analyze);

projectRouter.get("/:id/health", asyncHandler(monitoringController.getHealth));
projectRouter.get("/:id/metrics", asyncHandler(monitoringController.getMetrics));
projectRouter.get("/:id/health-history", asyncHandler(monitoringController.getHealthHistory));

import { rollbackController } from "../controllers/rollback.controller.js";

projectRouter.post("/:id/healing/evaluate", asyncHandler(healingController.evaluate));
projectRouter.get("/:id/healing/events", asyncHandler(healingController.getEvents));
projectRouter.get("/:id/healing/rules", asyncHandler(healingController.getRules));
projectRouter.put("/:id/healing/rules", asyncHandler(healingController.updateRules));
projectRouter.use("/:id/healing/agentic-runs", agenticHealingRouter);

projectRouter.get("/:id/rollbacks", asyncHandler(rollbackController.getRollbacks));


projectRouter.use("/:projectId/infrastructure", infrastructureRouter);



