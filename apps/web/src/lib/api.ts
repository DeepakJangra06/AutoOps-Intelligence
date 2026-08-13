/**
 * HTTP client for AutoOps API.
 * Auth token is read from localStorage; swap storage strategy later if needed.
 */
import type {
  Project,
  CreateProjectInput,
  ProjectAnalysisDetails,
  InfrastructureGenerationRecord,
  GenerateInfrastructureOptions,
  GeneratedFile,
} from "@autoops/shared-types";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000").replace(
  /\/$/,
  "",
);

const TOKEN_KEY = "autoops-access-token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

interface ApiSuccess<T> {
  success: true;
  data: T;
}

interface ApiFailure {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = getAccessToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  let payload: ApiSuccess<T> | ApiFailure | null = null;
  try {
    payload = (await response.json()) as ApiSuccess<T> | ApiFailure;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.success === false) {
    const failure = payload && "error" in payload ? payload.error : null;
    throw new ApiError(
      response.status,
      failure?.code ?? "REQUEST_FAILED",
      failure?.message ?? `Request failed with status ${response.status}`,
      failure?.details,
    );
  }

  return payload.data;
}

export type AuthRole = "ADMIN" | "DEVELOPER" | "VIEWER";

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  user: ApiUser;
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: string;
}

export const authApi = {
  register(input: {
    name: string;
    email: string;
    password: string;
    role?: "DEVELOPER" | "VIEWER";
  }) {
    return apiRequest<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  login(input: { email: string; password: string }) {
    return apiRequest<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  me() {
    return apiRequest<{ user: ApiUser }>("/api/auth/me", {
      method: "GET",
    });
  },
};

export const projectApi = {
  list() {
    return apiRequest<Project[]>("/api/projects", {
      method: "GET",
    });
  },

  getById(id: string) {
    return apiRequest<Project>(`/api/projects/${id}`, {
      method: "GET",
    });
  },

  create(input: CreateProjectInput) {
    return apiRequest<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  analyze(id: string) {
    return apiRequest<ProjectAnalysisDetails>(`/api/projects/${id}/analyze`, {
      method: "POST",
    });
  },
};

export const infrastructureApi = {
  generate(projectId: string, options: GenerateInfrastructureOptions = {}) {
    return apiRequest<InfrastructureGenerationRecord>(
      `/api/projects/${projectId}/infrastructure/generate`,
      {
        method: "POST",
        body: JSON.stringify(options),
      },
    );
  },

  getLatest(projectId: string) {
    return apiRequest<InfrastructureGenerationRecord | null>(
      `/api/projects/${projectId}/infrastructure/latest`,
      { method: "GET" },
    );
  },

  getHistory(projectId: string) {
    return apiRequest<InfrastructureGenerationRecord[]>(
      `/api/projects/${projectId}/infrastructure/history`,
      { method: "GET" },
    );
  },

  getById(projectId: string, generationId: string) {
    return apiRequest<InfrastructureGenerationRecord>(
      `/api/projects/${projectId}/infrastructure/generations/${generationId}`,
      { method: "GET" },
    );
  },
};

export const deploymentApi = {
  create(input: CreateDeploymentInput) {
    return apiRequest<Deployment>("/api/deployments", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  list(params?: { projectId?: string; status?: string }) {
    const query = new URLSearchParams();
    if (params?.projectId) query.set("projectId", params.projectId);
    if (params?.status) query.set("status", params.status);
    const qs = query.toString() ? `?${query.toString()}` : "";

    return apiRequest<Deployment[]>(`/api/deployments${qs}`, {
      method: "GET",
    });
  },

  getById(id: string) {
    return apiRequest<Deployment>(`/api/deployments/${id}`, {
      method: "GET",
    });
  },

  approve(id: string) {
    return apiRequest<Deployment>(`/api/deployments/${id}/approve`, {
      method: "POST",
    });
  },

  rollback(id: string) {
    return apiRequest<Deployment>(`/api/deployments/${id}/rollback`, {
      method: "POST",
    });
  },
};

export type {
  CreateDeploymentInput,
  Deployment,
  DeploymentPipelineStep,
  DeploymentStatus,
  GeneratedFile,
  InfrastructureGenerationRecord,
};


