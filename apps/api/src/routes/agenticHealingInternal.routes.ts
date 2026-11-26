import { Router } from "express";
import { agenticHealingInternalController } from "../controllers/agenticHealingInternal.controller.js";
import { authenticateAgenticInternal } from "../middleware/agenticInternalAuth.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  internalRecoveryExecutionSchema,
  internalRecoveryVerificationSchema,
} from "../validators/agenticHealing.validators.js";

export const agenticHealingInternalRouter = Router();

agenticHealingInternalRouter.use(authenticateAgenticInternal);
agenticHealingInternalRouter.post(
  "/execute",
  validateRequest(internalRecoveryExecutionSchema),
  asyncHandler(agenticHealingInternalController.execute),
);
agenticHealingInternalRouter.post(
  "/verify",
  validateRequest(internalRecoveryVerificationSchema),
  asyncHandler(agenticHealingInternalController.verify),
);
