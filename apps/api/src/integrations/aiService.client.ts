import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

export type AiHealthResponse = {
  status: string;
  service: string;
  version: string;
  openai_configured: boolean;
  model: string;
  environment: string;
  vector_store_status: string;
};

export interface AiChatHistoryItem {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiProjectFileSnippet {
  path: string;
  source: "repository" | "generated";
  content: string;
}

export interface AiProjectDeploymentContext {
  id: string;
  version: string;
  status: string;
  risk_score: number;
  failure_reason?: string | null;
  commit_hash?: string | null;
  started_at?: string | null;
  failed_steps: string[];
}

export interface AiProjectContextPayload {
  project_id?: string | null;
  project_name?: string | null;
  repository_url?: string | null;
  analysis_status?: string | null;
  detected_languages: string[];
  detected_frameworks: string[];
  detected_technologies: string[];
  structured_analysis?: Record<string, unknown> | null;
  repository_files: string[];
  generated_infrastructure_files: string[];
  file_excerpts: AiProjectFileSnippet[];
  infrastructure_validation_issues: string[];
  recent_deployments: AiProjectDeploymentContext[];
  health_summary?: Record<string, unknown> | null;
  context_warnings: string[];
}

export interface AiChatServiceRequest {
  userMessage: string;
  projectId?: string | null;
  conversationId?: string | null;
  conversation_history?: AiChatHistoryItem[];
  project_context?: AiProjectContextPayload;
}

export interface AiChatServiceResponse {
  answer: string;
  reply: string;
  relevant_files: string[];
  suggested_actions: string[];
  warnings: string[];
  model: string;
  conversation_id?: string | null;
  project_id?: string | null;
  foundation: boolean;
}

export interface AiGenerateInfrastructureRequest {
  project_name: string;
  repository_url?: string | null;
  stack: string[];
  environment: "development" | "staging" | "production";
  include: Array<"dockerfile" | "docker_compose" | "kubernetes" | "cicd" | "terraform">;
  requirements?: string | null;
  detected_languages: string[];
  detected_frameworks: string[];
  detected_technologies: string[];
  dependencies: string[];
  detected_ports: number[];
  build_commands: string[];
  start_commands: string[];
  file_excerpts: Array<{ path: string; content: string }>;
  structured_analysis?: Record<string, unknown> | null;
  options?: Record<string, unknown> | null;
}

export interface AiGeneratedInfraFile {
  filename: string;
  path: string;
  category: "docker" | "kubernetes" | "cicd" | "terraform";
  file_type: "dockerfile" | "yaml" | "hcl";
  description: string;
  content: string;
  validation_issues: Array<{
    file: string;
    severity: "error" | "warning";
    code: string;
    message: string;
    line?: number | null;
  }>;
}

export interface AiExplainRiskRequest {
  risk_score: number;
  failure_probability?: number;
  risk_level?: string;
  recommendation?: string;
  model_version?: string;
  confidence?: number;
  features?: Record<string, unknown>;
  relevant_features?: Array<{ name: string; value: number; importance?: number | null }>;
  contributing_factors?: string[];
  deployment_id?: string;
  policy_thresholds?: { low_max: number; medium_max: number };
}

export interface AiRiskFactorExplanation {
  factor: string;
  evidence: string;
  impact_direction: "increases_risk" | "reduces_risk" | "neutral";
  is_observed_evidence: boolean;
}

export interface AiExplainRiskResponse {
  explanation: string;
  risk_score: number;
  failure_probability?: number | null;
  risk_level?: string | null;
  recommendation?: string | null;
  model_version?: string | null;
  observed_evidence: string[];
  llm_hypotheses: string[];
  contributing_factors: AiRiskFactorExplanation[];
  suggested_tests: string[];
  deployment_precautions: string[];
  warnings: string[];
  model: string;
  foundation: boolean;
}

export interface AiInvestigateIncidentRequest {
  project_id: string;
  incident_summary: string;
  affected_service: string;
  symptoms: string[];
  observed_evidence: string[];
  metrics: Record<string, unknown>;
  log_evidence: string[];
  docker_container_status: string[];
  kubernetes_pod_status: string[];
  deployment_history: Array<Record<string, unknown>>;
  previous_incidents: Array<Record<string, unknown>>;
  source_availability: Record<string, string>;
  warnings: string[];
}

export interface AiIncidentRootCause {
  hypothesis: string;
  supporting_evidence: string[];
  confidence: number;
  status: "hypothesis";
}

export interface AiInvestigateIncidentResponse {
  incident_summary: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
  affected_service: string;
  observed_symptoms: string[];
  relevant_log_evidence: string[];
  possible_root_causes: AiIncidentRootCause[];
  confidence: number;
  uncertainty: string;
  recommended_recovery_actions: string[];
  verification_steps: string[];
  observed_evidence: string[];
  source_availability: Record<string, string>;
  warnings: string[];
  model: string;
  foundation: boolean;
}

export type AiRecoveryAction =
  | "RESTART_CONTAINER"
  | "ROLLBACK_DEPLOYMENT"
  | "SCALE_SERVICE"
  | "NOTIFY_ADMIN";

export interface AiAgenticHealingRequest {
  run_id: string;
  project_id: string;
  requested_by: string;
  requester_role: "ADMIN" | "DEVELOPER" | "VIEWER";
  incident_summary: string;
  affected_service: string;
  health: Record<string, unknown>;
  metrics: Record<string, unknown>;
  logs: string[];
  deployments: Array<Record<string, unknown>>;
  previous_incidents: Array<Record<string, unknown>>;
  evidence_warnings: string[];
  simulation_mode: boolean;
  max_replicas: number;
}

export interface AiAgenticHealingApproval {
  approved: boolean;
  approver_id: string;
  approver_role: "ADMIN" | "DEVELOPER" | "VIEWER";
  reason: string;
}

export interface AiAgenticHealingResponse {
  run_id: string;
  project_id: string;
  status: "RUNNING" | "PENDING_APPROVAL" | "SIMULATED" | "COMPLETED" | "DENIED" | "FAILED";
  current_step: string;
  steps: Array<{
    name: string;
    status: "COMPLETED" | "WAITING" | "SKIPPED" | "FAILED";
    details: string;
  }>;
  findings: string[];
  evidence_warnings: string[];
  root_cause_hypotheses: Array<{
    hypothesis: string;
    supporting_evidence: string[];
    confidence: number;
    status: "hypothesis";
  }>;
  proposed_action: {
    action: AiRecoveryAction;
    reason: string;
    target?: string | null;
    desired_replicas?: number | null;
  } | null;
  approval_required: boolean;
  approval_status: "NOT_REQUIRED" | "PENDING" | "APPROVED" | "DENIED";
  recovery_result?: Record<string, unknown> | null;
  verification?: Record<string, unknown> | null;
  audit_log: string[];
  simulation_mode: boolean;
  escalation_required: boolean;
}

export interface AiGenerateInfrastructureResponse {
  project_name: string;
  guidance: string;
  files: AiGeneratedInfraFile[];
  decisions: Array<{
    area: string;
    decision: string;
    evidence: string;
    reason: string;
  }>;
  recommendations: string[];
  warnings: string[];
  validation_passed: boolean;
  validation_summary: {
    total_files: number;
    total_errors: number;
    total_warnings: number;
    score: number;
  };
  review_required: boolean;
  auto_deploy_blocked: boolean;
  artifacts_requested: string[];
  model: string;
  foundation: boolean;
}

interface AiErrorEnvelope {
  success?: false;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export class AiServiceClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string = env.AI_SERVICE_URL) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  async health(timeoutMs = 2000): Promise<AiHealthResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl}/api/ai/health`, {
        method: "GET",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError(
          503,
          "AI_SERVICE_UNAVAILABLE",
          `AI service health check failed with status ${response.status}`,
        );
      }
      return (await response.json()) as AiHealthResponse;
    } catch (err: unknown) {
      if (err instanceof AppError) throw err;
      const isAbort = err instanceof Error && err.name === "AbortError";
      throw new AppError(
        503,
        "AI_SERVICE_UNAVAILABLE",
        isAbort
          ? `AI service health check timed out after ${Math.round(timeoutMs / 1000)}s`
          : `AI service is unreachable at ${this.baseUrl}.`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async _postJson<TResponse>(
    path: string,
    payload: unknown,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
    headers: Record<string, string> = {},
  ): Promise<TResponse> {
    if (!env.AI_SERVICE_INTERNAL_TOKEN) {
      throw new AppError(
        503,
        "AI_SERVICE_AUTH_NOT_CONFIGURED",
        "AI_SERVICE_INTERNAL_TOKEN is not configured for API-to-AI requests.",
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-AI-Service-Token": env.AI_SERVICE_INTERNAL_TOKEN,
          ...headers,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let errBody: AiErrorEnvelope | null = null;
        try {
          errBody = (await response.json()) as AiErrorEnvelope;
        } catch {
          errBody = null;
        }

        const code = errBody?.error?.code ?? "AI_SERVICE_ERROR";
        const message =
          errBody?.error?.message ??
          `AI service returned HTTP ${response.status}`;

        throw new AppError(response.status, code, message, errBody?.error?.details);
      }

      return (await response.json()) as TResponse;
    } catch (err: unknown) {
      if (err instanceof AppError) {
        throw err;
      }
      const isAbort = err instanceof Error && err.name === "AbortError";
      const message = isAbort
        ? `AI service request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : `AI service is unreachable at ${this.baseUrl}. Ensure apps/ai-service is running.`;
      throw new AppError(503, "AI_SERVICE_UNAVAILABLE", message);
    } finally {
      clearTimeout(timer);
    }
  }

  async chat(
    payload: AiChatServiceRequest,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiChatServiceResponse> {
    return this._postJson<AiChatServiceResponse>("/api/ai/chat", payload, timeoutMs);
  }

  async generateInfrastructure(
    payload: AiGenerateInfrastructureRequest,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiGenerateInfrastructureResponse> {
    return this._postJson<AiGenerateInfrastructureResponse>(
      "/api/ai/generate-infrastructure",
      payload,
      timeoutMs,
    );
  }

  async explainRisk(
    payload: AiExplainRiskRequest,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiExplainRiskResponse> {
    return this._postJson<AiExplainRiskResponse>("/api/ai/explain-risk", payload, timeoutMs);
  }

  async investigateIncident(
    payload: AiInvestigateIncidentRequest,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiInvestigateIncidentResponse> {
    return this._postJson<AiInvestigateIncidentResponse>(
      "/api/ai/investigate-incident",
      payload,
      timeoutMs,
    );
  }

  async startAgenticHealing(
    payload: AiAgenticHealingRequest,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiAgenticHealingResponse> {
    return this._postJson<AiAgenticHealingResponse>(
      "/api/agentic-healing/runs",
      payload,
      timeoutMs,
      { "X-Agentic-Internal-Token": env.AGENTIC_HEALING_INTERNAL_TOKEN },
    );
  }

  async decideAgenticHealingApproval(
    runId: string,
    payload: AiAgenticHealingApproval,
    timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
  ): Promise<AiAgenticHealingResponse> {
    return this._postJson<AiAgenticHealingResponse>(
      `/api/agentic-healing/runs/${encodeURIComponent(runId)}/approval`,
      payload,
      timeoutMs,
      { "X-Agentic-Internal-Token": env.AGENTIC_HEALING_INTERNAL_TOKEN },
    );
  }
}

export const aiServiceClient = new AiServiceClient();
