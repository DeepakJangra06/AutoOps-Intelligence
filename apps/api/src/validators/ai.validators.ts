import { z } from "zod";

export const copilotChatSchema = z.object({
  projectId: z.string().trim().min(1).max(128).nullable().optional(),
  conversationId: z.string().trim().min(1).max(128).nullable().optional(),
  userMessage: z
    .string()
    .trim()
    .min(1, "userMessage is required")
    .max(8000, "userMessage must not exceed 8000 characters"),
});

export const listConversationsQuerySchema = z.object({
  projectId: z.string().trim().min(1).max(128).optional(),
});

export type CopilotChatSchemaInput = z.infer<typeof copilotChatSchema>;
