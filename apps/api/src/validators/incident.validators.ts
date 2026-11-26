import { z } from "zod";

const evidenceLines = z
  .array(z.string().trim().min(1).max(4000))
  .max(100)
  .default([]);

export const investigateIncidentSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  incidentSummary: z.string().trim().min(1).max(8000),
  affectedService: z.string().trim().max(256).optional(),
  occurredAt: z.string().datetime().optional(),
  symptoms: z.array(z.string().trim().min(1).max(1000)).max(50).default([]),
  applicationLogs: evidenceLines,
  dockerContainerStatus: z.array(z.string().trim().min(1).max(1000)).max(100).default([]),
  kubernetesPodStatus: z.array(z.string().trim().min(1).max(1000)).max(100).default([]),
  deploymentId: z.string().trim().min(1).max(128).optional(),
});

export type InvestigateIncidentSchemaInput = z.infer<typeof investigateIncidentSchema>;
