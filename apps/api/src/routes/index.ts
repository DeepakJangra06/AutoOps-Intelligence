import { Router } from "express";
import { authRouter } from "./auth.routes.js";
import { healthRouter } from "./health.routes.js";
import { projectRouter } from "./project.routes.js";
import { deploymentRouter } from "./deployment.routes.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/health", healthRouter);
apiRouter.use("/projects", projectRouter);
apiRouter.use("/deployments", deploymentRouter);


