import { z } from "zod";

const deploymentStatusEnum = z.enum([
  "QUEUED",
  "BUILDING",
  "TESTING",
  "RISK_ANALYSIS",
  "APPROVAL_REQUIRED",
  "DEPLOYING",
  "SUCCESS",
  "FAILED",
  "ROLLED_BACK",
]);

export const createDeploymentSchema = z.object({
  projectId: z.string({ required_error: "projectId is required" }).min(1),
  version: z.string().optional(),
  commitHash: z.string().optional(),
  targetEnvironment: z.string().optional(),
  simulateHighRisk: z.boolean().optional(),
});

export const getDeploymentsQuerySchema = z.object({
  projectId: z.string().optional(),
  status: deploymentStatusEnum.optional(),
});

export type CreateDeploymentSchemaInput = z.infer<typeof createDeploymentSchema>;
