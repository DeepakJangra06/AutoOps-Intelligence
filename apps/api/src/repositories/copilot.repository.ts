import type { CopilotMessageRole } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const copilotRepository = {
  createConversation(data: {
    userId: string;
    projectId?: string | null;
    title: string;
  }) {
    return prisma.copilotConversation.create({
      data: {
        userId: data.userId,
        projectId: data.projectId ?? null,
        title: data.title,
      },
      include: {
        project: { select: { id: true, name: true } },
      },
    });
  },

  findConversationsByUser(userId: string, projectId?: string) {
    return prisma.copilotConversation.findMany({
      where: {
        userId,
        ...(projectId ? { projectId } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: {
        project: { select: { id: true, name: true } },
        _count: { select: { messages: true } },
      },
    });
  },

  findConversationById(id: string) {
    return prisma.copilotConversation.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, name: true } },
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
  },

  deleteConversation(id: string) {
    return prisma.copilotConversation.delete({
      where: { id },
    });
  },

  async saveTurn(data: {
    conversationId: string;
    userMessage: string;
    assistantAnswer: string;
    relevantFiles: string[];
    suggestedActions: string[];
    warnings: string[];
    model: string;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.copilotMessage.create({
        data: {
          conversationId: data.conversationId,
          role: "USER" as CopilotMessageRole,
          content: data.userMessage,
          relevantFiles: [],
          suggestedActions: [],
          warnings: [],
        },
      });

      const assistantMsg = await tx.copilotMessage.create({
        data: {
          conversationId: data.conversationId,
          role: "ASSISTANT" as CopilotMessageRole,
          content: data.assistantAnswer,
          relevantFiles: data.relevantFiles,
          suggestedActions: data.suggestedActions,
          warnings: data.warnings,
          model: data.model,
        },
      });

      await tx.copilotConversation.update({
        where: { id: data.conversationId },
        data: { updatedAt: new Date() },
      });

      return assistantMsg;
    });
  },
};
