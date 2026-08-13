export type DeploymentStatus =
  | "pending"
  | "running"
  | "success"
  | "failed"
  | "rolled_back";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type HealthStatus = "healthy" | "degraded" | "unhealthy" | "unknown";

export type HealingActionType = "rollback" | "restart" | "scale" | "notify";

export type HealingActionStatus = "completed" | "failed" | "in_progress";

export interface User {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "DEVELOPER" | "VIEWER";
}

export interface Project {
  id: string;
  name: string;
  repoUrl: string;
  stack: string[];
  environment: string;
  lastAnalyzedAt: string;
  health: HealthStatus;
  riskScore: number;
  riskLevel: RiskLevel;
  deploymentCount: number;
  status: "active" | "paused" | "archived";
}

export interface Deployment {
  id: string;
  projectId: string;
  projectName: string;
  version: string;
  environment: string;
  status: DeploymentStatus;
  riskScore: number;
  riskLevel: RiskLevel;
  startedAt: string;
  finishedAt?: string;
  durationSec?: number;
  triggeredBy: string;
  commitSha: string;
  message: string;
}

export interface ActivityItem {
  id: string;
  type: "deployment" | "analysis" | "healing" | "risk" | "infra";
  title: string;
  description: string;
  timestamp: string;
  projectName?: string;
  status?: DeploymentStatus | HealingActionStatus;
}

export interface HealingEvent {
  id: string;
  projectId: string;
  projectName: string;
  deploymentId: string;
  action: HealingActionType;
  status: HealingActionStatus;
  reason: string;
  triggeredAt: string;
  completedAt?: string;
  result: string;
}

export interface AnalysisResult {
  projectId: string;
  projectName: string;
  analyzedAt: string;
  languages: { name: string; percent: number }[];
  frameworks: string[];
  dependencies: { name: string; version: string; risk: RiskLevel }[];
  structure: { path: string; type: "dir" | "file"; note?: string }[];
  recommendations: string[];
}

export interface RiskPrediction {
  projectId: string;
  projectName: string;
  score: number;
  level: RiskLevel;
  modelVersion: string;
  assessedAt: string;
  factors: { name: string; impact: number; explanation: string }[];
  history: { date: string; score: number }[];
}

export interface InfraArtifact {
  id: string;
  projectId: string;
  type: "dockerfile" | "kubernetes" | "github-actions";
  name: string;
  updatedAt: string;
  preview: string;
}

export interface MonitoringMetric {
  name: string;
  value: number;
  unit: string;
  trend: number;
  status: HealthStatus;
}

export interface TimeSeriesPoint {
  label: string;
  value: number;
}

export interface DeploymentChartPoint {
  date: string;
  success: number;
  failed: number;
}

export interface DashboardSummary {
  totalProjects: number;
  totalDeployments: number;
  successfulDeployments: number;
  failedDeployments: number;
  currentRiskScore: number;
  currentRiskLevel: RiskLevel;
  healthScore: number;
  activeContainers: number;
  successFailureSeries: DeploymentChartPoint[];
  riskTrend: TimeSeriesPoint[];
  recentActivity: ActivityItem[];
  recentHealing: HealingEvent[];
  recentDeployments: Deployment[];
}

export interface SettingsProfile {
  organization: string;
  timezone: string;
  defaultEnvironment: string;
  notificationsEmail: boolean;
  notificationsSlack: boolean;
  autoHealEnabled: boolean;
  riskThreshold: number;
}
