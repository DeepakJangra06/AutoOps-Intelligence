import { z } from "zod";

export const generateInfrastructureSchema = z.object({
  port: z.coerce.number().int().positive().max(65535).optional(),
  environment: z.enum(["development", "staging", "production"]).optional(),
  replicas: z.coerce.number().int().min(1).max(20).optional(),
  cloudProvider: z.enum(["aws", "gcp", "azure", "generic"]).optional(),
  includeDatabase: z.boolean().optional(),
  databaseType: z.enum(["postgresql", "mysql", "mongodb", "redis"]).nullable().optional(),
  mode: z.enum(["template", "ai"]).optional(),
  requirements: z.string().max(4000).optional(),
});

export type GenerateInfrastructureInput = z.infer<typeof generateInfrastructureSchema>;
