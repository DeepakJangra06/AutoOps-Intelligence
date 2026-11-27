import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { ragIndexingService } from "../../services/ragIndexing.service.js";
import { ragServiceClient, type RagIndexRequest } from "../../integrations/ragService.client.js";
import { projectRepository } from "../../repositories/project.repository.js";
import { githubAnalysisService } from "../../services/githubAnalysis.service.js";
import { AppError } from "../../utils/AppError.js";

describe("RAG Indexing Service & Client", () => {
  it("enforces project ownership before indexing", async () => {
    const findStub = mock.method(projectRepository, "findById", async () => ({
      id: "proj-1",
      name: "Demo",
      repositoryUrl: "https://github.com/org/demo",
      owner: "org",
      repositoryName: "demo",
      createdBy: "owner-user",
      analysisStatus: "COMPLETED",
      detectedLanguages: [],
      detectedFrameworks: [],
      detectedTechnologies: [],
      structuredAnalysis: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    try {
      await assert.rejects(
        () => ragIndexingService.indexProject("proj-1", "other-user", "DEVELOPER"),
        (err: unknown) => err instanceof AppError && err.statusCode === 403 && err.code === "FORBIDDEN",
      );
    } finally {
      findStub.mock.restore();
    }
  });

  it("enforces project ownership before returning index status", async () => {
    const findStub = mock.method(projectRepository, "findById", async () => ({
      id: "proj-1",
      name: "Demo",
      repositoryUrl: "https://github.com/org/demo",
      owner: "org",
      repositoryName: "demo",
      createdBy: "owner-user",
      analysisStatus: "COMPLETED",
      detectedLanguages: [],
      detectedFrameworks: [],
      detectedTechnologies: [],
      structuredAnalysis: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    try {
      await assert.rejects(
        () => ragIndexingService.getIndexStatus("proj-1", "other-user", "DEVELOPER"),
        (err: unknown) =>
          err instanceof AppError && err.statusCode === 403 && err.code === "FORBIDDEN",
      );
    } finally {
      findStub.mock.restore();
    }
  });

  it("fetches indexable files from GitHub and forwards them to ragServiceClient", async () => {
    const findStub = mock.method(projectRepository, "findById", async () => ({
      id: "proj-2",
      name: "Demo",
      repositoryUrl: "https://github.com/org/demo",
      owner: "org",
      repositoryName: "demo",
      createdBy: "user-1",
      analysisStatus: "COMPLETED",
      detectedLanguages: [],
      detectedFrameworks: [],
      detectedTechnologies: [],
      structuredAnalysis: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const metaStub = mock.method(githubAnalysisService, "getRepositoryMetadata", async () => ({
      description: "Demo",
      defaultBranch: "main",
      stars: 1,
      topics: [],
      isPrivate: false,
      language: "TypeScript",
    }));

    const treeStub = mock.method(githubAnalysisService, "getRepositoryTree", async () => [
      { path: "Dockerfile", type: "blob" as const, size: 120 },
      { path: "logo.png", type: "blob" as const, size: 5000 },
      { path: "src", type: "tree" as const },
    ]);

    const fileStub = mock.method(
      githubAnalysisService,
      "getFileContent",
      async (_owner: string, _repo: string, filePath: string) =>
        filePath === "Dockerfile" ? "FROM node:20\n" : null,
    );

    let capturedReq: unknown = null;
    const indexStub = mock.method(ragServiceClient, "indexRepository", async (req: RagIndexRequest) => {
      capturedReq = req;
      return {
        success: true,
        project_id: req.projectId,
        repository: "org/demo",
        total_chunks_indexed: 1,
        indexed_files: ["Dockerfile"],
        skipped_files: [],
        skipped_reasons: {},
        commit_hash: "",
        message: "Indexed 1 chunk",
      };
    });

    try {
      const result = await ragIndexingService.indexProject("proj-2", "user-1", "DEVELOPER", true);
      assert.equal(result.projectId, "proj-2");
      assert.equal(result.totalChunks, 1);
      assert.deepEqual(result.indexedFiles, ["Dockerfile"]);
      assert.ok(capturedReq);
      const req = capturedReq as { forceReindex: boolean; files: Array<{ path: string }> };
      assert.equal(req.forceReindex, true);
      assert.deepEqual(
        req.files.map((f) => f.path),
        ["Dockerfile"],
      );
    } finally {
      findStub.mock.restore();
      metaStub.mock.restore();
      treeStub.mock.restore();
      fileStub.mock.restore();
      indexStub.mock.restore();
    }
  });
});
