import { Router } from "express";
import { agenticHealingController } from "../controllers/agenticHealing.controller.js";
import { authorize } from "../middleware/authorize.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  agenticHealingApprovalSchema,
  startAgenticHealingSchema,
} from "../validators/agenticHealing.validators.js";

export const agenticHealingRouter = Router({ mergeParams: true });

agenticHealingRouter.get("/", asyncHandler(agenticHealingController.list));
agenticHealingRouter.post(
  "/",
  validateRequest(startAgenticHealingSchema),
  asyncHandler(agenticHealingController.start),
);
agenticHealingRouter.post(
  "/:runId/approval",
  authorize("ADMIN"),
  validateRequest(agenticHealingApprovalSchema),
  asyncHandler(agenticHealingController.decideApproval),
);
