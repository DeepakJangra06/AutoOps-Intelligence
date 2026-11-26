import { Router } from "express";
import { ragController } from "../controllers/rag.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const ragRouter = Router();

ragRouter.use(authenticate);

/**
 * POST /api/rag/:projectId/index
 * Index or re-index the project's GitHub repository.
 * Body: { forceReindex?: boolean }
 */
ragRouter.post("/:projectId/index", asyncHandler(ragController.indexProject));

/**
 * DELETE /api/rag/:projectId/index
 * Delete all vectors for the project.
 */
ragRouter.delete("/:projectId/index", asyncHandler(ragController.deleteIndex));

/**
 * GET /api/rag/:projectId/status
 * Get the current RAG index status for a project.
 */
ragRouter.get("/:projectId/status", asyncHandler(ragController.getIndexStatus));
