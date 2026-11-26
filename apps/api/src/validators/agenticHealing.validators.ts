import { z } from "zod";

const allowedAction = z.enum([
  "RESTART_CONTAINER",
  "ROLLBACK_DEPLOYMENT",
  "SCALE_SERVICE",
  "NOTIFY_ADMIN",
]);

export const startAgenticHealingSchema = z.object({
  incidentSummary: z.string().trim().min(1).max(8000),
  affectedService: z.string().trim().max(256).optional(),
  applicationLogs: z.array(z.string().trim().min(1).max(4000)).max(100).default([]),
}).strict();

export const agenticHealingApprovalSchema = z.object({
  approved: z.boolean(),
  reason: z.string().trim().max(1000).default(""),
}).strict();

export const internalRecoveryExecutionSchema = z.object({
  run_id: z.string().trim().min(1).max(128),
  project_id: z.string().trim().min(1).max(128),
  action: z.object({
    action: allowedAction,
    reason: z.string().trim().min(1).max(2000),
    target: z.string().trim().max(256).optional().nullable(),
    desired_replicas: z.number().int().min(1).max(100).optional().nullable(),
  }).strict(),
  simulation_mode: z.boolean(),
}).strict().superRefine((request, context) => {
  if (
    (request.action.action === "RESTART_CONTAINER" ||
      request.action.action === "ROLLBACK_DEPLOYMENT" ||
      request.action.action === "SCALE_SERVICE") &&
    !request.action.target
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["action", "target"],
      message: "This operation requires an explicitly validated target.",
    });
  }
  if (
    request.action.action === "SCALE_SERVICE" &&
    request.action.desired_replicas === undefined
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["action", "desired_replicas"],
      message: "Scaling requires an explicit replica count.",
    });
  }
});

export const internalRecoveryVerificationSchema = z.object({
  project_id: z.string().trim().min(1).max(128),
  run_id: z.string().trim().min(1).max(128),
}).strict();

export type StartAgenticHealingInput = z.infer<typeof startAgenticHealingSchema>;
export type AgenticHealingApprovalInput = z.infer<typeof agenticHealingApprovalSchema>;
export type InternalRecoveryExecutionInput = z.infer<typeof internalRecoveryExecutionSchema>;
