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
  CreateDeploymentInput,
  Deployment,
  DeploymentPipelineStep,
  DeploymentStatus,
  DeploymentRiskDetails,
  DeploymentRiskPrediction,
  RiskContributingFactor,
  HistoricalRiskPoint,
  ApplicationHealthRecord,
  PrometheusMetrics,
  ProjectHealthSummary,
  HealingAction,
  HealingTriggerType,
  SelfHealingRuleConfig,
  SelfHealingEventRecord,
  SelfHealingEvaluationResult,
  AgenticHealingApprovalInput,
  AgenticHealingStartRequest,
  RollbackTrigger,
  RollbackEventStatus,
  RollbackEventRecord,
  RollbackExecutionResult,
  CopilotChatRequest,
  CopilotChatMessage,
  CopilotChatResponse,
  CopilotConversationSummary,
  CopilotConversationDetail,
  IncidentInvestigationReport,
  IncidentInvestigationRequest,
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

export interface EvaluationMetric {
  value: number | null;
  sample_count: number;
  unit: string;
}

export interface EvaluationRun {
  schema_version: 1;
  run_id: string;
  component: "rag" | "ml-risk" | "incident" | "self-healing" | "infrastructure";
  evaluated_at: string;
  dataset: {
    name: string;
    data_class: "synthetic" | "real";
    sha256: string;
    record_count: number;
  };
  model_versions: Record<string, string>;
  configuration: Record<string, unknown>;
  metrics: Record<string, EvaluationMetric>;
  details: {
    confusion_matrix?: {
      labels: string[];
      predicted_labels: string[];
      counts: number[][];
    };
  };
}

export interface AiServiceHealth {
  status: string;
  service: string;
  version: string;
  openai_configured: boolean;
  model: string;
  environment: string;
  vector_store_status: string;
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

  generateAi(projectId: string, options: GenerateInfrastructureOptions = {}) {
    return apiRequest<InfrastructureGenerationRecord>(
      `/api/projects/${projectId}/infrastructure/generate-ai`,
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

  getRisk(id: string) {
    return apiRequest<DeploymentRiskDetails>(`/api/deployments/${id}/risk`, {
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

export const monitoringApi = {
  getHealth(projectId: string) {
    return apiRequest<ProjectHealthSummary>(`/api/projects/${projectId}/health`, {
      method: "GET",
    });
  },

  getMetrics(projectId: string) {
    return apiRequest<PrometheusMetrics>(`/api/projects/${projectId}/metrics`, {
      method: "GET",
    });
  },

  getHealthHistory(projectId: string, limit: number = 20) {
    return apiRequest<ApplicationHealthRecord[]>(
      `/api/projects/${projectId}/health-history?limit=${limit}`,
      { method: "GET" },
    );
  },
};

export const healingApi = {
  evaluate(projectId: string, telemetry?: Record<string, unknown>) {
    return apiRequest<SelfHealingEvaluationResult>(`/api/projects/${projectId}/healing/evaluate`, {
      method: "POST",
      body: telemetry ? JSON.stringify(telemetry) : undefined,
    });
  },

  getEvents(projectId: string, limit: number = 20) {
    return apiRequest<SelfHealingEventRecord[]>(
      `/api/projects/${projectId}/healing/events?limit=${limit}`,
      { method: "GET" },
    );
  },

  getRules(projectId: string) {
    return apiRequest<SelfHealingRuleConfig[]>(`/api/projects/${projectId}/healing/rules`, {
      method: "GET",
    });
  },

  updateRules(projectId: string, rules: SelfHealingRuleConfig[]) {
    return apiRequest<SelfHealingRuleConfig[]>(`/api/projects/${projectId}/healing/rules`, {
      method: "PUT",
      body: JSON.stringify(rules),
    });
  },

  listAgenticRuns(projectId: string) {
    return apiRequest<SelfHealingEventRecord[]>(
      `/api/projects/${projectId}/healing/agentic-runs`,
      { method: "GET" },
    );
  },

  startAgenticRun(projectId: string, input: AgenticHealingStartRequest) {
    return apiRequest<SelfHealingEventRecord>(
      `/api/projects/${projectId}/healing/agentic-runs`,
      { method: "POST", body: JSON.stringify(input) },
    );
  },

  decideAgenticRun(
    projectId: string,
    runId: string,
    input: AgenticHealingApprovalInput,
  ) {
    return apiRequest<SelfHealingEventRecord>(
      `/api/projects/${projectId}/healing/agentic-runs/${encodeURIComponent(runId)}/approval`,
      { method: "POST", body: JSON.stringify(input) },
    );
  },
};

export const rollbackApi = {
  autoRollback(deploymentId: string, trigger: RollbackTrigger = "DEPLOYMENT_FAILURE", reason?: string) {
    return apiRequest<RollbackExecutionResult>(`/api/deployments/${deploymentId}/auto-rollback`, {
      method: "POST",
      body: JSON.stringify({ trigger, reason }),
    });
  },

  getRollbacks(projectId: string, limit: number = 20) {
    return apiRequest<RollbackEventRecord[]>(`/api/projects/${projectId}/rollbacks?limit=${limit}`, {
      method: "GET",
    });
  },

  markStable(deploymentId: string) {
    return apiRequest<{ success: boolean; message: string }>(`/api/deployments/${deploymentId}/mark-stable`, {
      method: "POST",
    });
  },
};

export const aiApi = {
  health() {
    return apiRequest<AiServiceHealth>("/api/ai/health", { method: "GET" });
  },

  chat(input: CopilotChatRequest) {
    return apiRequest<CopilotChatResponse>("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  listConversations(projectId?: string) {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
    return apiRequest<CopilotConversationSummary[]>(`/api/ai/conversations${qs}`, {
      method: "GET",
    });
  },

  getConversation(id: string) {
    return apiRequest<CopilotConversationDetail>(`/api/ai/conversations/${id}`, {
      method: "GET",
    });
  },

  deleteConversation(id: string) {
    return apiRequest<{ deleted: boolean; id: string }>(`/api/ai/conversations/${id}`, {
      method: "DELETE",
    });
  },
};

export const incidentApi = {
  investigate(input: IncidentInvestigationRequest) {
    return apiRequest<IncidentInvestigationReport>("/api/incidents/investigate", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};

export const evaluationApi = {
  listRuns() {
    return apiRequest<EvaluationRun[]>("/api/evaluations/runs", { method: "GET" });
  },
};

export type {
  CreateDeploymentInput,
  Deployment,
  DeploymentPipelineStep,
  DeploymentStatus,
  DeploymentRiskDetails,
  DeploymentRiskPrediction,
  RiskContributingFactor,
  HistoricalRiskPoint,
  ApplicationHealthRecord,
  PrometheusMetrics,
  ProjectHealthSummary,
  HealingAction,
  HealingTriggerType,
  SelfHealingRuleConfig,
  SelfHealingEventRecord,
  SelfHealingEvaluationResult,
  RollbackTrigger,
  RollbackEventStatus,
  RollbackEventRecord,
  RollbackExecutionResult,
  GeneratedFile,
  InfrastructureGenerationRecord,
  CopilotChatRequest,
  CopilotChatMessage,
  CopilotChatResponse,
  CopilotConversationSummary,
  CopilotConversationDetail,
  IncidentInvestigationReport,
  IncidentInvestigationRequest,
};






