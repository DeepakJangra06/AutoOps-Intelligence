import type { Request, Response } from "express";
import { copilotService } from "../services/copilot.service.js";
import { aiServiceClient } from "../integrations/aiService.client.js";
import { AppError } from "../utils/AppError.js";
import type { CopilotChatSchemaInput } from "../validators/ai.validators.js";

export const aiController = {
  async health(_req: Request, res: Response) {
    const result = await aiServiceClient.health();
    res.status(200).json({ success: true, data: result });
  },

  async chat(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const result = await copilotService.chat(
      req.user.id,
      req.user.role,
      req.body as CopilotChatSchemaInput,
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  },

  async listConversations(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const projectId =
      typeof req.query.projectId === "string" && req.query.projectId.trim()
        ? req.query.projectId.trim()
        : undefined;

    const conversations = await copilotService.listConversations(req.user.id, projectId);

    res.status(200).json({
      success: true,
      data: conversations,
    });
  },

  async getConversation(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Conversation ID is required");
    }

    const detail = await copilotService.getConversation(req.user.id, req.user.role, id);

    res.status(200).json({
      success: true,
      data: detail,
    });
  },

  async deleteConversation(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const { id } = req.params;
    if (!id) {
      throw new AppError(400, "VALIDATION_ERROR", "Conversation ID is required");
    }

    await copilotService.deleteConversation(req.user.id, req.user.role, id);

    res.status(200).json({
      success: true,
      data: { deleted: true, id },
    });
  },
};
