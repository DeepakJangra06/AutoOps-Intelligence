import { Router } from "express";
import { evaluationController } from "../controllers/evaluation.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const evaluationRouter = Router();

evaluationRouter.use(authenticate);
evaluationRouter.get("/runs", asyncHandler(evaluationController.listRuns));
