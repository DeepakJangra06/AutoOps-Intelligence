/**
 * RAG Indexing Service (API layer)
 *
 * Fetches repository files from GitHub and sends them to the ai-service
 * RAG indexing endpoint. This service:
 *   1. Reads the project record and verifies ownership.
 *   2. Fetches the repository file tree from GitHub.
 *   3. Downloads the content of indexable files (bounded in size).
 *   4. Calls ragServiceClient.indexRepository() to process, embed, and store.
 *   5. Returns an indexing summary.
 *
 * The ai-service enforces all filtering (secrets, node_modules, extensions, etc.).
 * We pre-filter at the API layer only by size and binary heuristics to avoid
 * sending obviously non-indexable content over the wire.
 */

import type { TreeItem } from "./githubAnalysis.service.js";
import { githubAnalysisService } from "./githubAnalysis.service.js";
import { ragServiceClient, type RagIndexResponse } from "../integrations/ragService.client.js";
import { projectRepository } from "../repositories/project.repository.js";
import { AppError } from "../utils/AppError.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Max bytes to fetch per file (avoid sending huge files to the embedder). */
const MAX_FILE_BYTES = 100_000;

/** Max files to send per indexing call. */
const MAX_FILES_PER_INDEX = 200;

/** Timeout for each GitHub file fetch (ms). */
const FILE_FETCH_TIMEOUT_MS = 5_000;

/** Extensions to pre-filter at the API layer (saves bandwidth). */
const PRE_FILTER_EXTS = new Set([
  ".md", ".rst", ".txt",
  ".py",
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".yaml", ".yml", ".toml", ".json",
  ".tf", ".tfvars",
  ".sh", ".bash",
  ".go", ".rs", ".java", ".rb",
  ".dockerfile",
]);

const PRE_FILTER_BARE = new Set([
  "dockerfile",
  "makefile",
  "jenkinsfile",
  "vagrantfile",
  "procfile",
  "gemfile",
  "containerfile",
]);

function isIndexableByExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const bare = lower.split("/").pop() ?? lower;
  if (PRE_FILTER_BARE.has(bare) || bare.startsWith("dockerfile.")) return true;
  if (!bare.includes(".")) return false;
  const ext = "." + bare.split(".").pop()!;
  return PRE_FILTER_EXTS.has(ext);
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export interface RagIndexingResult {
  projectId: string;
  repository: string;
  totalChunks: number;
  indexedFiles: string[];
  skippedFiles: string[];
  message: string;
}

export const ragIndexingService = {
  /**
   * Index or re-index a project's GitHub repository.
   *
   * @param projectId  - The AutoOps project ID (used for vector isolation).
   * @param userId     - The requesting user ID (for ownership check).
   * @param userRole   - The requesting user role.
   * @param forceReindex - When true, wipe existing vectors before indexing.
   */
  async indexProject(
    projectId: string,
    userId: string,
    userRole: string,
    forceReindex = false,
  ): Promise<RagIndexingResult> {
    // 1. Ownership check
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project ${projectId} not found.`);
    }
    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }

    // 2. Fetch repository tree
    let treeItems: TreeItem[] = [];
    let commitHash = "";
    try {
      const metadata = await githubAnalysisService.getRepositoryMetadata(
        project.owner,
        project.repositoryName,
      );
      const tree = await githubAnalysisService.getRepositoryTree(
        project.owner,
        project.repositoryName,
        metadata.defaultBranch,
      );
      treeItems = tree.filter((item) => item.type === "blob");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "GitHub unavailable";
      throw new AppError(
        502,
        "GITHUB_API_ERROR",
        `Could not fetch repository tree for indexing: ${msg}`,
      );
    }

    // 3. Pre-filter by extension + size
    const candidateFiles = treeItems.filter(
      (item) =>
        isIndexableByExtension(item.path) &&
        (item.size === undefined || item.size <= MAX_FILE_BYTES),
    );

    if (candidateFiles.length === 0) {
      return {
        projectId,
        repository: `${project.owner}/${project.repositoryName}`,
        totalChunks: 0,
        indexedFiles: [],
        skippedFiles: [],
        message: "No indexable files found in repository.",
      };
    }

    // 4. Download file contents in parallel (bounded concurrency via chunking)
    const toFetch = candidateFiles.slice(0, MAX_FILES_PER_INDEX);
    const CONCURRENCY = 10;
    const fetchedFiles: Array<{ path: string; content: string }> = [];

    for (let i = 0; i < toFetch.length; i += CONCURRENCY) {
      const batch = toFetch.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (item) => {
          const content = await withTimeout(
            githubAnalysisService.getFileContent(
              project.owner,
              project.repositoryName,
              item.path,
            ),
            FILE_FETCH_TIMEOUT_MS,
          );
          return content ? { path: item.path, content } : null;
        }),
      );
      for (const r of results) {
        if (r) fetchedFiles.push(r);
      }
    }

    if (fetchedFiles.length === 0) {
      return {
        projectId,
        repository: `${project.owner}/${project.repositoryName}`,
        totalChunks: 0,
        indexedFiles: [],
        skippedFiles: toFetch.map((f) => f.path),
        message: "Could not fetch any file content from GitHub.",
      };
    }

    // 5. Send to ai-service for embedding + storage
    const indexResult: RagIndexResponse = await ragServiceClient.indexRepository({
      projectId,
      repositoryUrl: project.repositoryUrl,
      files: fetchedFiles.map((f) => ({
        path: f.path,
        content: f.content,
        commit_hash: commitHash,
      })),
      commitHash,
      forceReindex,
    });

    return {
      projectId,
      repository: indexResult.repository,
      totalChunks: indexResult.total_chunks_indexed,
      indexedFiles: indexResult.indexed_files,
      skippedFiles: indexResult.skipped_files,
      message: indexResult.message,
    };
  },

  /**
   * Delete the vector index for a project.
   */
  async deleteProjectIndex(
    projectId: string,
    userId: string,
    userRole: string,
  ): Promise<{ deletedChunks: number; message: string }> {
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project ${projectId} not found.`);
    }
    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }
    const result = await ragServiceClient.deleteIndex(projectId);
    return { deletedChunks: result.deleted_chunks, message: result.message };
  },

  async getIndexStatus(projectId: string, userId: string, userRole: string) {
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project ${projectId} not found.`);
    }
    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }
    return ragServiceClient.getIndexStatus(projectId);
  },
};
