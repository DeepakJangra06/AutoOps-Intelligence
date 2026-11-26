import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { copilotChatSchema } from "../../validators/ai.validators.js";
import { AiServiceClient } from "../../integrations/aiService.client.js";
import { CopilotService } from "../../services/copilot.service.js";
import { copilotContextService } from "../../services/copilotContext.service.js";
import { copilotRepository } from "../../repositories/copilot.repository.js";
import { aiServiceClient } from "../../integrations/aiService.client.js";
import { AppError } from "../../utils/AppError.js";

describe("AI DevOps Copilot — Validation, Client, and Orchestration", () => {
  it("validates copilot chat requests and rejects blank userMessage", () => {
    const valid = copilotChatSchema.safeParse({
      projectId: "proj_1",
      conversationId: null,
      userMessage: "Explain my project architecture.",
    });
    assert.equal(valid.success, true);

    const blank = copilotChatSchema.safeParse({
      projectId: "proj_1",
      userMessage: "   ",
    });
    assert.equal(blank.success, false);
  });

  it("maps 503 CONFIGURATION_ERROR from ai-service cleanly into AppError", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: "CONFIGURATION_ERROR",
            message: "OPENAI_API_KEY is not configured.",
          },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;

    try {
      const client = new AiServiceClient("http://localhost:8001");
      await assert.rejects(
        () => client.chat({ userMessage: "Explain my CI/CD pipeline" }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 503);
          assert.equal(err.code, "CONFIGURATION_ERROR");
          return true;
        },
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("orchestrates context retrieval, AI call, and conversation persistence", async () => {
    const service = new CopilotService();
    const now = new Date("2026-11-26T10:00:00Z");

    const buildContextMock = mock.method(copilotContextService, "buildContext", async () => ({
      projectId: "proj_1",
      projectContext: {
        project_id: "proj_1",
        project_name: "autoops-demo",
        repository_url: "https://github.com/example/autoops-demo",
        analysis_status: "COMPLETED",
        detected_languages: ["TypeScript"],
        detected_frameworks: ["Express"],
        detected_technologies: ["Docker"],
        structured_analysis: null,
        repository_files: ["Dockerfile", "package.json"],
        generated_infrastructure_files: ["k8s/deployment.yaml"],
        file_excerpts: [],
        infrastructure_validation_issues: [],
        recent_deployments: [],
        health_summary: null,
        context_warnings: [],
      },
    }));

    const chatMock = mock.method(aiServiceClient, "chat", async () => ({
      answer: "Your service uses Express and Docker.",
      reply: "Your service uses Express and Docker.",
      relevant_files: ["Dockerfile", "k8s/deployment.yaml"],
      suggested_actions: ["Pin Node base image tag"],
      warnings: [],
      model: "gpt-4o-mini",
      conversation_id: null,
      project_id: "proj_1",
      foundation: false,
    }));

    const createConvMock = mock.method(copilotRepository, "createConversation", async () => ({
      id: "conv_1",
      userId: "user_1",
      projectId: "proj_1",
      title: "Explain my project architecture.",
      createdAt: now,
      updatedAt: now,
      project: { id: "proj_1", name: "autoops-demo" },
    }));

    const saveTurnMock = mock.method(copilotRepository, "saveTurn", async () => ({
      id: "msg_2",
      conversationId: "conv_1",
      role: "ASSISTANT" as const,
      content: "Your service uses Express and Docker.",
      relevantFiles: ["Dockerfile", "k8s/deployment.yaml"],
      suggestedActions: ["Pin Node base image tag"],
      warnings: [],
      model: "gpt-4o-mini",
      createdAt: now,
    }));

    try {
      const response = await service.chat("user_1", "DEVELOPER", {
        projectId: "proj_1",
        userMessage: "Explain my project architecture.",
      });

      assert.equal(response.conversationId, "conv_1");
      assert.equal(response.messageId, "msg_2");
      assert.equal(response.projectId, "proj_1");
      assert.deepEqual(response.relevantFiles, ["Dockerfile", "k8s/deployment.yaml"]);
      assert.deepEqual(response.suggestedActions, ["Pin Node base image tag"]);
      assert.equal(response.model, "gpt-4o-mini");
      assert.equal(buildContextMock.mock.callCount(), 1);
      assert.equal(chatMock.mock.callCount(), 1);
      assert.equal(createConvMock.mock.callCount(), 1);
      assert.equal(saveTurnMock.mock.callCount(), 1);
    } finally {
      buildContextMock.mock.restore();
      chatMock.mock.restore();
      createConvMock.mock.restore();
      saveTurnMock.mock.restore();
    }
  });
});
