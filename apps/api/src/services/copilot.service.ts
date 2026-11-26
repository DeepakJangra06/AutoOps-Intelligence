import type {
  CopilotChatMessage,
  CopilotChatRequest,
  CopilotChatResponse,
  CopilotConversationDetail,
  CopilotConversationSummary,
} from "@autoops/shared-types";
import {
  aiServiceClient,
  type AiChatHistoryItem,
} from "../integrations/aiService.client.js";
import { copilotRepository } from "../repositories/copilot.repository.js";
import { copilotContextService } from "./copilotContext.service.js";
import { AppError } from "../utils/AppError.js";

function buildConversationTitle(userMessage: string): string {
  const clean = userMessage.replace(/\s+/g, " ").trim();
  if (clean.length <= 64) return clean;
  return `${clean.slice(0, 61)}...`;
}

export class CopilotService {
  async chat(
    userId: string,
    userRole: string,
    input: CopilotChatRequest,
  ): Promise<CopilotChatResponse> {
    const trimmedMessage = input.userMessage.trim();
    if (!trimmedMessage) {
      throw new AppError(400, "VALIDATION_ERROR", "userMessage is required");
    }

    let existingConversation: Awaited<
      ReturnType<typeof copilotRepository.findConversationById>
    > = null;

    if (input.conversationId) {
      existingConversation = await copilotRepository.findConversationById(
        input.conversationId,
      );
      if (!existingConversation) {
        throw new AppError(
          404,
          "CONVERSATION_NOT_FOUND",
          `Conversation with id ${input.conversationId} was not found.`,
        );
      }
      if (existingConversation.userId !== userId && userRole !== "ADMIN") {
        throw new AppError(403, "FORBIDDEN", "You do not have access to this conversation.");
      }
    }

    const effectiveProjectId =
      input.projectId !== undefined
        ? input.projectId
        : (existingConversation?.projectId ?? null);

    const { projectId, projectContext } = await copilotContextService.buildContext(
      effectiveProjectId,
      userId,
      userRole,
      trimmedMessage,
    );

    const history: AiChatHistoryItem[] = existingConversation
      ? existingConversation.messages.slice(-12).map((m) => ({
          role: m.role === "ASSISTANT" ? "assistant" : "user",
          content: m.content,
        }))
      : [];

    const aiResponse = await aiServiceClient.chat({
      userMessage: trimmedMessage,
      projectId,
      conversationId: existingConversation?.id ?? null,
      conversation_history: history,
      project_context: projectContext,
    });

    const conversation =
      existingConversation ??
      (await copilotRepository.createConversation({
        userId,
        projectId,
        title: buildConversationTitle(trimmedMessage),
      }));

    const assistantMsg = await copilotRepository.saveTurn({
      conversationId: conversation.id,
      userMessage: trimmedMessage,
      assistantAnswer: aiResponse.answer,
      relevantFiles: aiResponse.relevant_files,
      suggestedActions: aiResponse.suggested_actions,
      warnings: aiResponse.warnings,
      model: aiResponse.model,
    });

    return {
      conversationId: conversation.id,
      messageId: assistantMsg.id,
      projectId: conversation.projectId,
      title: conversation.title,
      answer: assistantMsg.content,
      relevantFiles: assistantMsg.relevantFiles,
      suggestedActions: assistantMsg.suggestedActions,
      warnings: assistantMsg.warnings,
      model: assistantMsg.model ?? aiResponse.model,
      createdAt: assistantMsg.createdAt.toISOString(),
    };
  }

  async listConversations(
    userId: string,
    projectId?: string,
  ): Promise<CopilotConversationSummary[]> {
    const records = await copilotRepository.findConversationsByUser(userId, projectId);
    return records.map((rec) => ({
      id: rec.id,
      projectId: rec.projectId,
      projectName: rec.project?.name ?? null,
      title: rec.title,
      createdAt: rec.createdAt.toISOString(),
      updatedAt: rec.updatedAt.toISOString(),
      messageCount: rec._count.messages,
    }));
  }

  async getConversation(
    userId: string,
    userRole: string,
    conversationId: string,
  ): Promise<CopilotConversationDetail> {
    const record = await copilotRepository.findConversationById(conversationId);
    if (!record) {
      throw new AppError(
        404,
        "CONVERSATION_NOT_FOUND",
        `Conversation with id ${conversationId} was not found.`,
      );
    }
    if (record.userId !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this conversation.");
    }

    const messages: CopilotChatMessage[] = record.messages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      role: m.role === "ASSISTANT" ? "assistant" : "user",
      content: m.content,
      relevantFiles: m.relevantFiles,
      suggestedActions: m.suggestedActions,
      warnings: m.warnings,
      model: m.model,
      createdAt: m.createdAt.toISOString(),
    }));

    return {
      conversation: {
        id: record.id,
        projectId: record.projectId,
        projectName: record.project?.name ?? null,
        title: record.title,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
        messageCount: messages.length,
      },
      messages,
    };
  }

  async deleteConversation(
    userId: string,
    userRole: string,
    conversationId: string,
  ): Promise<void> {
    const record = await copilotRepository.findConversationById(conversationId);
    if (!record) {
      throw new AppError(
        404,
        "CONVERSATION_NOT_FOUND",
        `Conversation with id ${conversationId} was not found.`,
      );
    }
    if (record.userId !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this conversation.");
    }

    await copilotRepository.deleteConversation(conversationId);
  }
}

export const copilotService = new CopilotService();
