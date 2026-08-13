import { Router } from "express";
import { projectController } from "../controllers/project.controller.js";
import { infrastructureRouter } from "./infrastructure.routes.js";
import { authenticate } from "../middleware/authenticate.js";
import { validateRequest } from "../middleware/validate.js";
import { createProjectSchema } from "../validators/project.validators.js";

export const projectRouter = Router();

projectRouter.use(authenticate);

projectRouter.post("/", validateRequest(createProjectSchema), projectController.create);
projectRouter.get("/", projectController.list);
projectRouter.get("/:id", projectController.getById);
projectRouter.post("/:id/analyze", projectController.analyze);

projectRouter.use("/:projectId/infrastructure", infrastructureRouter);

