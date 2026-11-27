import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { copilotChatSchema } from "../../validators/ai.validators.js";
import { AiServiceClient } from "../../integrations/aiService.client.js";
import { RagServiceClient } from "../../integrations/ragService.client.js";
import { CopilotService } from "../../services/copilot.service.js";
import { copilotContextService } from "../../services/copilotContext.service.js";
import { copilotRepository } from "../../repositories/copilot.repository.js";
import { aiServiceClient } from "../../integrations/aiService.client.js";
import { env } from "../../config/env.js";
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
    const originalInternalToken = env.AI_SERVICE_INTERNAL_TOKEN;
    env.AI_SERVICE_INTERNAL_TOKEN = "test-ai-service-internal-token";
    globalThis.fetch = (async (_input, init) => {
      assert.equal(
        new Headers(init?.headers).get("X-AI-Service-Token"),
        "test-ai-service-internal-token",
      );
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: "CONFIGURATION_ERROR",
            message: "OPENAI_API_KEY is not configured.",
          },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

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
      env.AI_SERVICE_INTERNAL_TOKEN = originalInternalToken;
    }
  });

  it("fails closed when the API-to-AI token is missing", async () => {
    const originalInternalToken = env.AI_SERVICE_INTERNAL_TOKEN;
    env.AI_SERVICE_INTERNAL_TOKEN = "";

    try {
      const client = new AiServiceClient("http://localhost:8001");
      await assert.rejects(
        () => client.chat({ userMessage: "test" }),
        (err: unknown) => {
          assert.ok(err instanceof AppError);
          assert.equal(err.statusCode, 503);
          assert.equal(err.code, "AI_SERVICE_AUTH_NOT_CONFIGURED");
          return true;
        },
      );
    } finally {
      env.AI_SERVICE_INTERNAL_TOKEN = originalInternalToken;
    }
  });

  it("authenticates RAG status requests and encodes project IDs", async () => {
    const originalFetch = globalThis.fetch;
    const originalInternalToken = env.AI_SERVICE_INTERNAL_TOKEN;
    env.AI_SERVICE_INTERNAL_TOKEN = "test-ai-service-internal-token";
    globalThis.fetch = (async (input, init) => {
      assert.equal(String(input), "http://localhost:8001/api/rag/status/project%2F1");
      assert.equal(
        new Headers(init?.headers).get("X-AI-Service-Token"),
        "test-ai-service-internal-token",
      );
      return new Response(
        JSON.stringify({
          project_id: "project/1",
          status: {
            project_id: "project/1",
            repository: "",
            total_chunks: 0,
            indexed_files: [],
            skipped_files: [],
            commit_hash: null,
            indexed_at: null,
            status: "empty",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const client = new RagServiceClient("http://localhost:8001", 1000);
      const response = await client.getIndexStatus("project/1");
      assert.equal(response.project_id, "project/1");
    } finally {
      globalThis.fetch = originalFetch;
      env.AI_SERVICE_INTERNAL_TOKEN = originalInternalToken;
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
