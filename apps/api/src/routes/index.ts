import { Router } from "express";
import { aiRouter } from "./ai.routes.js";
import { authRouter } from "./auth.routes.js";
import { healthRouter } from "./health.routes.js";
import { projectRouter } from "./project.routes.js";
import { deploymentRouter } from "./deployment.routes.js";
import { ragRouter } from "./rag.routes.js";
import { incidentRouter } from "./incident.routes.js";
import { agenticHealingInternalRouter } from "./agenticHealingInternal.routes.js";
import { evaluationRouter } from "./evaluation.routes.js";

export const apiRouter = Router();

apiRouter.use("/ai", aiRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/health", healthRouter);
apiRouter.use("/projects", projectRouter);
apiRouter.use("/deployments", deploymentRouter);
apiRouter.use("/rag", ragRouter);
apiRouter.use("/incidents", incidentRouter);
apiRouter.use("/internal/agentic-healing", agenticHealingInternalRouter);
apiRouter.use("/evaluations", evaluationRouter);

