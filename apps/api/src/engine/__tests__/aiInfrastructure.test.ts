import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { infrastructureGenerationService } from "../../services/infrastructureGeneration.service.js";
import { projectRepository } from "../../repositories/project.repository.js";
import { infrastructureRepository } from "../../repositories/infrastructure.repository.js";
import { githubAnalysisService } from "../../services/githubAnalysis.service.js";
import {
  aiServiceClient,
  type AiGenerateInfrastructureRequest,
} from "../../integrations/aiService.client.js";
import { AppError } from "../../utils/AppError.js";

describe("AI-Powered Infrastructure Generation Service", () => {
  it("requires completed repository analysis before AI generation", async () => {
    const findStub = mock.method(projectRepository, "findById", async () => ({
      id: "proj-pending",
      name: "Demo",
      repositoryUrl: "https://github.com/org/demo",
      owner: "org",
      repositoryName: "demo",
      createdBy: "user-1",
      analysisStatus: "PENDING",
      detectedLanguages: [],
      detectedFrameworks: [],
      detectedTechnologies: [],
      structuredAnalysis: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    try {
      await assert.rejects(
        () => infrastructureGenerationService.generateAiInfrastructure("proj-pending", {}, "user-1"),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === "ANALYSIS_REQUIRED",
      );
    } finally {
      findStub.mock.restore();
    }
  });

  it("extracts verified repo evidence, calls aiServiceClient, validates files, and persists record", async () => {
    const findStub = mock.method(projectRepository, "findById", async () => ({
      id: "proj-ready",
      name: "Payments API",
      repositoryUrl: "https://github.com/org/payments",
      owner: "org",
      repositoryName: "payments",
      createdBy: "user-1",
      analysisStatus: "COMPLETED",
      detectedLanguages: ["TypeScript"],
      detectedFrameworks: ["Express"],
      detectedTechnologies: ["Docker", "PostgreSQL"],
      structuredAnalysis: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const ghStub = mock.method(
      githubAnalysisService,
      "getFileContent",
      async (_owner: string, _repo: string, filePath: string) => {
        if (filePath === "package.json") {
          return JSON.stringify({
            dependencies: { express: "^4.21.2", prisma: "^6.1.0" },
            scripts: { build: "tsc -p tsconfig.json", start: "node dist/index.js" },
          });
        }
        if (filePath === "Dockerfile") {
          return "FROM node:20-alpine\nEXPOSE 4000\n";
        }
        return null;
      },
    );

    let capturedPayload: unknown = null;
    const aiStub = mock.method(
      aiServiceClient,
      "generateInfrastructure",
      async (req: AiGenerateInfrastructureRequest) => {
      capturedPayload = req;
      return {
        project_name: req.project_name,
        guidance: "Grounded in package.json and Dockerfile.",
        files: [
          {
            filename: "Dockerfile",
            path: "Dockerfile",
            category: "docker" as const,
            file_type: "dockerfile" as const,
            description: "Multi-stage Express Dockerfile",
            content: "FROM node:20-alpine\nUSER node\nEXPOSE 4000\nCMD [\"node\", \"dist/index.js\"]\n",
            validation_issues: [],
          },
          {
            filename: "secret.yaml",
            path: "k8s/secret.yaml",
            category: "kubernetes" as const,
            file_type: "yaml" as const,
            description: "Kubernetes Secret template",
            content: "apiVersion: v1\nkind: Secret\nmetadata:\n  name: payments-secret\nstringData:\n  DATABASE_URL: \"${DATABASE_URL}\"\n",
            validation_issues: [],
          },
        ],
        decisions: [
          {
            area: "Port",
            decision: "EXPOSE 4000",
            evidence: "Dockerfile",
            reason: "Observed EXPOSE 4000 in existing Dockerfile",
          },
        ],
        recommendations: ["Review resource limits before applying."],
        warnings: [],
        validation_passed: true,
        validation_summary: { total_files: 2, total_errors: 0, total_warnings: 0, score: 100 },
        review_required: true,
        auto_deploy_blocked: true,
        artifacts_requested: ["dockerfile", "docker_compose", "kubernetes", "cicd"],
        model: "gpt-4o-mini",
        foundation: false,
      };
    });

    const createStub = mock.method(
      infrastructureRepository,
      "create",
      async (data: Parameters<typeof infrastructureRepository.create>[0]) => ({
      id: "gen-ai-1",
      projectId: data.projectId,
      stackSnapshot: data.stackSnapshot,
      files: data.files,
      validationPassed: data.validationPassed,
      validationSummary: data.validationSummary,
      createdBy: data.createdBy,
      createdAt: new Date("2026-11-26T10:00:00Z"),
      updatedAt: new Date("2026-11-26T10:00:00Z"),
    }));

    try {
      const record = await infrastructureGenerationService.generateAiInfrastructure(
        "proj-ready",
        { environment: "production" },
        "user-1",
      );

      assert.equal(record.mode, "ai");
      assert.equal(record.reviewRequired, true);
      assert.equal(record.files.length, 2);
      assert.equal(record.decisions?.length, 1);

      const req = capturedPayload as {
        dependencies: string[];
        detected_ports: number[];
        build_commands: string[];
      };
      assert.ok(req.dependencies.includes("express"));
      assert.ok(req.detected_ports.includes(4000));
      assert.ok(req.build_commands.some((c) => c.includes("tsc")));
    } finally {
      findStub.mock.restore();
      ghStub.mock.restore();
      aiStub.mock.restore();
      createStub.mock.restore();
    }
  });
});
