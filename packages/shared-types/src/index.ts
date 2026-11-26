export type ServiceName = "web" | "api" | "ml-service" | "ai-service";

export interface HealthResponse {
  status: "ok" | "degraded" | "error";
  service: ServiceName;
  timestamp: string;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export type AnalysisStatus = "PENDING" | "ANALYZING" | "COMPLETED" | "FAILED";

export type ProjectType =
  | "full-stack"
  | "frontend"
  | "backend"
  | "microservices"
  | "infrastructure"
  | "library"
  | "unknown";

export interface FrontendProfile {
  framework: string | null;
  language: string | null;
}

export interface BackendProfile {
  framework: string | null;
  language: string | null;
}

export interface DatabaseProfile {
  detected: boolean;
  technology: string | null;
  indicators?: string[];
}

export interface DevOpsProfile {
  docker: boolean;
  kubernetes: boolean;
  ciCd: boolean;
  terraform: boolean;
}

export interface StructuredAnalysisResult {
  projectType: ProjectType;
  languages: string[];
  frontend: FrontendProfile;
  backend: BackendProfile;
  database: DatabaseProfile;
  packageManagers: string[];
  buildTools: string[];
  devops: DevOpsProfile;
}

export interface Project {
  id: string;
  name: string;
  repositoryUrl: string;
  owner: string;
  repositoryName: string;
  detectedLanguages: string[];
  detectedFrameworks: string[];
  detectedTechnologies: string[];
  structuredAnalysis?: StructuredAnalysisResult | null;
  analysisStatus: AnalysisStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  repositoryUrl: string;
  name?: string;
}

export interface DetectedFile {
  path: string;
  category: "frontend" | "backend" | "infrastructure" | "workflow" | "other";
  type: string;
}

export interface ProjectAnalysisDetails {
  project: Project;
  detectedFiles: DetectedFile[];
  treeCount: number;
  metadata?: {
    description?: string | null;
    defaultBranch?: string;
    stars?: number;
    topics?: string[];
    isPrivate?: boolean;
  };
}

export type InfrastructureCategory = "docker" | "kubernetes" | "cicd" | "terraform";

export interface InfrastructureValidationIssue {
  file: string;
  severity: "error" | "warning";
  code: string;
  message: string;
  line?: number;
}

export interface InfrastructureValidationSummary {
  totalFiles: number;
  totalErrors: number;
  totalWarnings: number;
  score: number; // 0 - 100
}

export interface GeneratedFile {
  filename: string;
  path: string;
  content: string;
  category: InfrastructureCategory;
  fileType: string;
  description: string;
  validationIssues: InfrastructureValidationIssue[];
}

export type InfrastructureGenerationMode = "template" | "ai";

export interface InfrastructureDecision {
  area: string;
  decision: string;
  evidence: string;
  reason: string;
}

export interface InfrastructureGenerationRecord {
  id: string;
  projectId: string;
  stackSnapshot: StructuredAnalysisResult | Record<string, unknown>;
  files: GeneratedFile[];
  validationPassed: boolean;
  validationSummary: InfrastructureValidationSummary;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  mode?: InfrastructureGenerationMode;
  model?: string;
  guidance?: string;
  decisions?: InfrastructureDecision[];
  recommendations?: string[];
  warnings?: string[];
  reviewRequired?: boolean;
}

export interface GenerateInfrastructureOptions {
  port?: number;
  environment?: "development" | "staging" | "production";
  replicas?: number;
  cloudProvider?: "aws" | "gcp" | "azure" | "generic";
  includeDatabase?: boolean;
  databaseType?: "postgresql" | "mysql" | "mongodb" | "redis" | null;
  mode?: InfrastructureGenerationMode;
  requirements?: string;
}

export type DeploymentStatus =
  | "QUEUED"
  | "BUILDING"
  | "TESTING"
  | "RISK_ANALYSIS"
  | "APPROVAL_REQUIRED"
  | "DEPLOYING"
  | "SUCCESS"
  | "FAILED"
  | "ROLLED_BACK";

export interface DeploymentPipelineStep {
  stepNumber: number;
  name: string;
  description: string;
  status: "PENDING" | "RUNNING" | "PASSED" | "FAILED" | "SKIPPED";
  durationSeconds?: number;
  logs?: string[];
  errorDetails?: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  version: string;
  commitHash: string;
  status: DeploymentStatus;
  startedAt: string;
  completedAt?: string | null;
  duration?: number | null;
  riskScore: number;
  failureReason?: string | null;
  rollbackStatus?: string | null;
  isStable?: boolean;
  stabilizedAt?: string | null;
  previousStableId?: string | null;
  rollbackReason?: string | null;
  pipelineSteps?: DeploymentPipelineStep[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}


export interface CreateDeploymentInput {
  projectId: string;
  version?: string;
  commitHash?: string;
  targetEnvironment?: string;
  /** Local dev only: force high-risk score to trigger approval gate */
  simulateHighRisk?: boolean;
}

export interface DeploymentRollbackResult {
  deployment: Deployment;
  message: string;
  previousVersion?: string;
}

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type RiskRecommendation = "AUTOMATIC_DEPLOYMENT" | "MANUAL_APPROVAL" | "BLOCK_DEPLOYMENT";

export interface DeploymentFeatures {
  files_changed: number;
  lines_added: number;
  lines_deleted: number;
  test_failures: number;
  test_coverage: number;
  code_complexity: number;
  modules_affected: number;
  previous_deployment_failures: number;
  deployment_frequency: number;
  previous_rollback_count: number;
}

export interface DeploymentRiskPrediction {
  id: string;
  deploymentId: string;
  riskScore: number;
  failureProbability: number;
  riskPercentage: number;
  riskLevel: RiskLevel;
  recommendation: RiskRecommendation;
  confidence: number;
  modelVersion: string;
  featureSnapshot: DeploymentFeatures;
  createdAt: string;
}

export interface RelevantFeatureInfo {
  name: string;
  value: number;
  /** Present only when the trained estimator exposes real importances. Never LLM-estimated. */
  importance?: number | null;
}

export interface PolicyThresholds {
  lowMax: number;
  mediumMax: number;
}

export interface RiskContributingFactor {
  name: string;
  /** Real model importance when available; null when the model does not expose weights. */
  impact: number | null;
  explanation: string;
  source: "model_importance" | "observed_telemetry";
}

export interface RiskFactorExplanation {
  factor: string;
  evidence: string;
  impactDirection: "increases_risk" | "reduces_risk" | "neutral";
  isObservedEvidence: boolean;
}

export interface RiskLlmExplanation {
  explanation: string;
  observedEvidence: string[];
  llmHypotheses: string[];
  contributingFactors: RiskFactorExplanation[];
  suggestedTests: string[];
  deploymentPrecautions: string[];
  warnings: string[];
  model: string;
}

export interface HistoricalRiskPoint {
  id: string;
  version: string;
  riskPercentage: number;
  riskLevel: RiskLevel;
  timestamp: string;
}

export interface DeploymentRiskDetails {
  prediction: DeploymentRiskPrediction;
  contributingFactors: RiskContributingFactor[];
  relevantFeatures: RelevantFeatureInfo[];
  policyThresholds: PolicyThresholds;
  confidence: number;
  recommendation: RiskRecommendation;
  historicalRisk: HistoricalRiskPoint[];
  llmExplanation: RiskLlmExplanation | null;
  explanationUnavailableReason?: string | null;
}

export interface ApplicationHealthRecord {
  id: string;
  projectId: string;
  deploymentId?: string | null;
  healthScore: number;
  errorRate: number;
  latency: number;
  cpuUsage: number;
  memoryUsage: number;
  containerRestarts: number;
  isMock: boolean;
  timestamp: string;
}

export interface HealthScoreWeights {
  errorRateMultiplier: number;
  latencyThresholdMs: number;
  latencyMultiplier: number;
  cpuThresholdPercent: number;
  memoryThresholdPercent: number;
  resourceMultiplier: number;
  restartPenaltyPerInstance: number;
}

export interface PrometheusMetrics {
  cpuUsageRatio: number;
  memoryUsagePercent: number;
  requestCountTotal: number;
  responseLatencyMs: number;
  http4xxErrorsTotal: number;
  http5xxErrorsTotal: number;
  containerRestartsTotal: number;
  applicationHealthScore: number;
  rawPrometheusText?: string;
  isMock: boolean;
}

export interface ProjectHealthSummary {
  projectId: string;
  currentHealth: ApplicationHealthRecord;
  status: "healthy" | "degraded" | "unhealthy";
  scoringFormula: string;
  weights: HealthScoreWeights;
  isMock: boolean;
}

export type HealingAction =
  | "RESTART_CONTAINER"
  | "ROLLBACK_DEPLOYMENT"
  | "SCALE_SERVICE"
  | "NOTIFY_ADMIN"
  | "SCALE_UP"
  | "SCALE_DOWN"
  | "MARK_DEPLOYMENT_UNHEALTHY"
  | "REQUIRE_MANUAL_INTERVENTION";

export type HealingTriggerType =
  | "ERROR_RATE"
  | "CONTAINER_RESTARTS"
  | "CPU_USAGE"
  | "HEALTH_SCORE"
  | "MEMORY_USAGE";

export type HealingEventStatus =
  | "PENDING_APPROVAL"
  | "PENDING"
  | "EXECUTING"
  | "RECOVERY_EXECUTING"
  | "SIMULATED"
  | "COMPLETED"
  | "DENIED"
  | "FAILED"
  | "SKIPPED";

export type AgenticHealingStatus =
  | "RUNNING"
  | "PENDING_APPROVAL"
  | "SIMULATED"
  | "COMPLETED"
  | "DENIED"
  | "FAILED";

export interface AgenticRecoveryProposal {
  action: "RESTART_CONTAINER" | "ROLLBACK_DEPLOYMENT" | "SCALE_SERVICE" | "NOTIFY_ADMIN";
  reason: string;
  target?: string | null;
  desired_replicas?: number | null;
}

export interface AgenticWorkflowStep {
  name: string;
  status: "COMPLETED" | "WAITING" | "SKIPPED" | "FAILED";
  details: string;
}

export interface AgenticHealingWorkflowSnapshot {
  run_id: string;
  project_id: string;
  status: AgenticHealingStatus;
  current_step: string;
  steps: AgenticWorkflowStep[];
  findings: string[];
  evidence_warnings: string[];
  root_cause_hypotheses: Array<{
    hypothesis: string;
    supporting_evidence: string[];
    confidence: number;
    status: "hypothesis";
  }>;
  proposed_action: AgenticRecoveryProposal | null;
  approval_required: boolean;
  approval_status: "NOT_REQUIRED" | "PENDING" | "APPROVED" | "DENIED";
  recovery_result?: Record<string, unknown> | null;
  verification?: Record<string, unknown> | null;
  audit_log: string[];
  simulation_mode: boolean;
  escalation_required: boolean;
}

export interface AgenticHealingStartRequest {
  incidentSummary: string;
  affectedService: string;
  applicationLogs: string[];
}

export interface AgenticHealingApprovalInput {
  approved: boolean;
  reason?: string;
}

export interface SelfHealingRuleConfig {
  id: string;
  name: string;
  triggerType: HealingTriggerType;
  comparator: ">" | "<" | ">=" | "<=";
  threshold: number;
  action: HealingAction;
  cooldownSeconds: number;
  enabled: boolean;
}

export interface SelfHealingEventRecord {
  id: string;
  projectId: string;
  deploymentId?: string | null;
  triggerType: HealingTriggerType;
  triggerValue: number;
  threshold: number;
  action: HealingAction;
  status: HealingEventStatus;
  result?: {
    summary: string;
    mode: "SAFE_SIMULATION" | "PRODUCTION";
    auditLog: string[];
    skippedReason?: string;
    agenticWorkflow?: AgenticHealingWorkflowSnapshot;
  } | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface SelfHealingEvaluationResult {
  projectId: string;
  evaluatedRulesCount: number;
  triggeredEvents: SelfHealingEventRecord[];
  isSafeMode: boolean;
}

export type RollbackTrigger =
  | "DEPLOYMENT_FAILURE"
  | "CRITICAL_HEALTH_DEGRADATION"
  | "HIGH_ERROR_RATE"
  | "FAILED_HEALTH_CHECK"
  | "SELF_HEALING_ENGINE";

export type RollbackEventStatus =
  | "PENDING"
  | "EXECUTING"
  | "SUCCESS"
  | "FAILED"
  | "LOOP_BLOCKED";

export interface RollbackEventRecord {
  id: string;
  projectId: string;
  failedDeploymentId?: string | null;
  targetStableDeploymentId?: string | null;
  trigger: RollbackTrigger;
  status: RollbackEventStatus;
  result?: {
    summary: string;
    mode: "SAFE_SIMULATION" | "PRODUCTION";
    auditLog: string[];
    loopBlocked?: boolean;
    rollbackCountInWindow?: number;
  } | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface RollbackExecutionResult {
  rollbackEvent: RollbackEventRecord;
  targetStableDeploymentId?: string | null;
  targetStableVersion?: string | null;
  message: string;
}

export type CopilotMessageRole = "user" | "assistant";

export interface CopilotChatRequest {
  projectId?: string | null;
  conversationId?: string | null;
  userMessage: string;
}

export interface CopilotChatMessage {
  id: string;
  conversationId: string;
  role: CopilotMessageRole;
  content: string;
  relevantFiles: string[];
  suggestedActions: string[];
  warnings: string[];
  model?: string | null;
  createdAt: string;
}

export interface CopilotConversationSummary {
  id: string;
  projectId?: string | null;
  projectName?: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface CopilotConversationDetail {
  conversation: CopilotConversationSummary;
  messages: CopilotChatMessage[];
}

export interface CopilotChatResponse {
  conversationId: string;
  messageId: string;
  projectId?: string | null;
  title: string;
  answer: string;
  relevantFiles: string[];
  suggestedActions: string[];
  warnings: string[];
  model: string;
  createdAt: string;
}

export type IncidentSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export interface IncidentInvestigationRequest {
  projectId: string;
  incidentSummary: string;
  affectedService?: string;
  occurredAt?: string;
  symptoms: string[];
  applicationLogs: string[];
  dockerContainerStatus: string[];
  kubernetesPodStatus: string[];
  deploymentId?: string;
}

export interface IncidentDeploymentEvidence {
  id: string;
  version: string;
  status: string;
  startedAt: string;
  riskPercentage: number;
  failureReason: string | null;
  failedSteps: string[];
}

export interface IncidentEvidenceSnapshot {
  projectId: string;
  projectName: string;
  incidentSummary: string;
  affectedService: string;
  occurredAt: string | null;
  observedSymptoms: string[];
  anomalies: string[];
  metrics: {
    health: {
      healthScore: number;
      errorRate: number;
      latencyMs: number;
      cpuUsagePercent: number;
      memoryUsagePercent: number;
      containerRestarts: number;
      isMock: boolean;
      timestamp: string;
    } | null;
    prometheus: {
      http4xxErrorsTotal: number;
      http5xxErrorsTotal: number;
      requestCountTotal: number;
      containerRestartsTotal: number;
      isMock: boolean;
    } | null;
  };
  logEvidence: string[];
  dockerContainerStatus: string[];
  kubernetesPodStatus: string[];
  deploymentHistory: IncidentDeploymentEvidence[];
  previousIncidents: Array<Record<string, unknown>>;
  sourceAvailability: Record<string, string>;
  warnings: string[];
}

export interface IncidentRootCauseHypothesis {
  hypothesis: string;
  supportingEvidence: string[];
  confidence: number;
  status: "hypothesis";
}

export interface IncidentInvestigationReport {
  incidentSummary: string;
  severity: IncidentSeverity;
  affectedService: string;
  observedSymptoms: string[];
  relevantLogEvidence: string[];
  possibleRootCauses: IncidentRootCauseHypothesis[];
  confidence: number;
  uncertainty: string;
  recommendedRecoveryActions: string[];
  verificationSteps: string[];
  evidence: IncidentEvidenceSnapshot;
  warnings: string[];
  model: string;
}






