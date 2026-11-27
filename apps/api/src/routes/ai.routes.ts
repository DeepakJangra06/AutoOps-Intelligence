import { Router } from "express";
import { aiController } from "../controllers/ai.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateRequest } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  copilotChatSchema,
  listConversationsQuerySchema,
} from "../validators/ai.validators.js";

export const aiRouter = Router();

aiRouter.use(authenticate);

aiRouter.get("/health", asyncHandler(aiController.health));

aiRouter.post(
  "/chat",
  validateRequest(copilotChatSchema),
  asyncHandler(aiController.chat),
);

aiRouter.get(
  "/conversations",
  validateRequest(listConversationsQuerySchema, "query"),
  asyncHandler(aiController.listConversations),
);

aiRouter.get(
  "/conversations/:id",
  asyncHandler(aiController.getConversation),
);

aiRouter.delete(
  "/conversations/:id",
  asyncHandler(aiController.deleteConversation),
);
