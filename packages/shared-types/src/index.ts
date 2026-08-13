export type ServiceName = "web" | "api" | "ml-service";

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
}

export interface GenerateInfrastructureOptions {
  port?: number;
  environment?: "development" | "staging" | "production";
  replicas?: number;
  cloudProvider?: "aws" | "gcp" | "azure" | "generic";
  includeDatabase?: boolean;
  databaseType?: "postgresql" | "mysql" | "mongodb" | "redis" | null;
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


