import { z } from "zod";

export const createProjectSchema = z.object({
  repositoryUrl: z
    .string({ required_error: "repositoryUrl is required" })
    .min(1, "repositoryUrl is required"),
  name: z.string().optional(),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
