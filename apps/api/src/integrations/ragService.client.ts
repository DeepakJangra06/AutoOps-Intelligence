/**
 * RAG indexing client — sends repository files to the ai-service for embedding.
 *
 * The API layer owns GitHub file fetching (via githubAnalysisService) and
 * passes raw file content to the ai-service, which handles filtering, chunking,
 * embedding, and ChromaDB storage.
 *
 * Project-level isolation is enforced by the ai-service (one ChromaDB collection
 * per projectId). The API never mixes project data.
 */

import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

// ---------------------------------------------------------------------------
// Request / response shapes
// ---------------------------------------------------------------------------

export interface RagIndexableFile {
  path: string;
  content: string;
  commit_hash?: string;
}

export interface RagIndexRequest {
  projectId: string;
  repositoryUrl: string;
  files: RagIndexableFile[];
  commitHash?: string;
  forceReindex?: boolean;
  chunkSize?: number;
  chunkOverlap?: number;
}

export interface RagIndexResponse {
  success: boolean;
  project_id: string;
  repository: string;
  total_chunks_indexed: number;
  indexed_files: string[];
  skipped_files: string[];
  skipped_reasons: Record<string, string>;
  commit_hash: string;
  message: string;
}

export interface RagRetrieveRequest {
  projectId: string;
  query: string;
  topK?: number;
  fileFilter?: string[];
}

export interface RagChunk {
  chunk_id: string;
  file_path: string;
  content: string;
  score: number;
  metadata: Record<string, unknown>;
}

export interface RagRetrieveResponse {
  project_id: string;
  query: string;
  chunks: RagChunk[];
  total_retrieved: number;
  index_status: "ready" | "empty";
}

export interface RagDeleteResponse {
  success: boolean;
  project_id: string;
  deleted_chunks: number;
  message: string;
}

export interface RagStatusResponse {
  project_id: string;
  status: {
    project_id: string;
    repository: string;
    total_chunks: number;
    indexed_files: string[];
    skipped_files: string[];
    commit_hash: string | null;
    indexed_at: string | null;
    status: "ready" | "empty" | "indexing" | "error";
  };
}

interface AiErrorEnvelope {
  success?: false;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class RagServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(
    baseUrl: string = env.AI_SERVICE_URL,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs;
  }

  private async _post<T>(path: string, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        let errBody: AiErrorEnvelope | null = null;
        try {
          errBody = (await response.json()) as AiErrorEnvelope;
        } catch {
          errBody = null;
        }
        throw new AppError(
          response.status,
          errBody?.error?.code ?? "RAG_SERVICE_ERROR",
          errBody?.error?.message ?? `RAG service returned HTTP ${response.status}`,
          errBody?.error?.details,
        );
      }
      return (await response.json()) as T;
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      const isAbort = err instanceof Error && err.name === "AbortError";
      throw new AppError(
        503,
        "AI_SERVICE_UNAVAILABLE",
        isAbort
          ? `RAG service request timed out after ${Math.round(this.timeoutMs / 1000)}s`
          : `RAG service is unreachable at ${this.baseUrl}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async _delete<T>(path: string, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(response.status, "RAG_SERVICE_ERROR", `HTTP ${response.status}`);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async indexRepository(req: RagIndexRequest): Promise<RagIndexResponse> {
    return this._post<RagIndexResponse>("/api/rag/index", req);
  }

  async retrieveChunks(req: RagRetrieveRequest): Promise<RagRetrieveResponse> {
    return this._post<RagRetrieveResponse>("/api/rag/retrieve", req);
  }

  async deleteIndex(projectId: string): Promise<RagDeleteResponse> {
    return this._delete<RagDeleteResponse>("/api/rag/index", { projectId });
  }

  async getIndexStatus(projectId: string): Promise<RagStatusResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`${this.baseUrl}/api/rag/status/${projectId}`, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(response.status, "RAG_SERVICE_ERROR", `HTTP ${response.status}`);
      }
      return (await response.json()) as RagStatusResponse;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const ragServiceClient = new RagServiceClient();
