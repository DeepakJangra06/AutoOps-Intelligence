/**
 * Mock data layer for AutoOps Intelligence frontend.
 *
 * Replace exports in `src/data/index.ts` with real API clients later.
 * Do not import this module from production API code paths once wired.
 */
import type {
  AnalysisResult,
  DashboardSummary,
  Deployment,
  HealingEvent,
  InfraArtifact,
  MonitoringMetric,
  Project,
  RiskPrediction,
  SettingsProfile,
  User,
} from "@/types/domain";

export const MOCK_CURRENT_USER: User = {
  id: "usr_01",
  name: "Dana Patel",
  email: "dana@autoops.dev",
  role: "ADMIN",
};

export const MOCK_PROJECTS: Project[] = [
  {
    id: "prj_checkout",
    name: "checkout-service",
    repoUrl: "https://github.com/acme/checkout-service",
    stack: ["Node.js", "Express", "PostgreSQL"],
    environment: "production",
    lastAnalyzedAt: "2026-07-25T08:12:00Z",
    health: "healthy",
    riskScore: 28,
    riskLevel: "low",
    deploymentCount: 42,
    status: "active",
  },
  {
    id: "prj_payments",
    name: "payments-gateway",
    repoUrl: "https://github.com/acme/payments-gateway",
    stack: ["Go", "gRPC", "Redis"],
    environment: "production",
    lastAnalyzedAt: "2026-07-25T06:40:00Z",
    health: "degraded",
    riskScore: 67,
    riskLevel: "high",
    deploymentCount: 31,
    status: "active",
  },
  {
    id: "prj_frontend",
    name: "storefront-web",
    repoUrl: "https://github.com/acme/storefront-web",
    stack: ["React", "Vite", "Tailwind"],
    environment: "staging",
    lastAnalyzedAt: "2026-07-24T21:05:00Z",
    health: "healthy",
    riskScore: 41,
    riskLevel: "medium",
    deploymentCount: 58,
    status: "active",
  },
  {
    id: "prj_ml",
    name: "fraud-ml-api",
    repoUrl: "https://github.com/acme/fraud-ml-api",
    stack: ["Python", "FastAPI", "scikit-learn"],
    environment: "production",
    lastAnalyzedAt: "2026-07-24T18:22:00Z",
    health: "healthy",
    riskScore: 35,
    riskLevel: "medium",
    deploymentCount: 19,
    status: "active",
  },
  {
    id: "prj_ops",
    name: "ops-telemetry",
    repoUrl: "https://github.com/acme/ops-telemetry",
    stack: ["TypeScript", "NestJS", "Kafka"],
    environment: "production",
    lastAnalyzedAt: "2026-07-23T14:10:00Z",
    health: "unhealthy",
    riskScore: 82,
    riskLevel: "critical",
    deploymentCount: 12,
    status: "paused",
  },
];

export const MOCK_DEPLOYMENTS: Deployment[] = [
  {
    id: "dep_901",
    projectId: "prj_checkout",
    projectName: "checkout-service",
    version: "v2.14.3",
    environment: "production",
    status: "success",
    riskScore: 24,
    riskLevel: "low",
    startedAt: "2026-07-25T07:55:00Z",
    finishedAt: "2026-07-25T08:02:00Z",
    durationSec: 420,
    triggeredBy: "Dana Patel",
    commitSha: "a1b2c3d",
    message: "Reduce cart latency under peak load",
  },
  {
    id: "dep_900",
    projectId: "prj_payments",
    projectName: "payments-gateway",
    version: "v1.9.0",
    environment: "production",
    status: "failed",
    riskScore: 71,
    riskLevel: "high",
    startedAt: "2026-07-25T05:20:00Z",
    finishedAt: "2026-07-25T05:28:00Z",
    durationSec: 480,
    triggeredBy: "CI Pipeline",
    commitSha: "e4f5a6b",
    message: "Enable new settlement path",
  },
  {
    id: "dep_899",
    projectId: "prj_frontend",
    projectName: "storefront-web",
    version: "v4.2.1",
    environment: "staging",
    status: "success",
    riskScore: 38,
    riskLevel: "medium",
    startedAt: "2026-07-24T22:10:00Z",
    finishedAt: "2026-07-24T22:16:00Z",
    durationSec: 360,
    triggeredBy: "Jordan Lee",
    commitSha: "c7d8e9f",
    message: "Checkout redesign polish",
  },
  {
    id: "dep_898",
    projectId: "prj_ml",
    projectName: "fraud-ml-api",
    version: "v0.8.4",
    environment: "production",
    status: "rolled_back",
    riskScore: 64,
    riskLevel: "high",
    startedAt: "2026-07-24T16:40:00Z",
    finishedAt: "2026-07-24T16:55:00Z",
    durationSec: 900,
    triggeredBy: "AutoHeal",
    commitSha: "1122334",
    message: "Model feature flag default on",
  },
  {
    id: "dep_897",
    projectId: "prj_ops",
    projectName: "ops-telemetry",
    version: "v3.1.0",
    environment: "production",
    status: "running",
    riskScore: 79,
    riskLevel: "critical",
    startedAt: "2026-07-25T09:00:00Z",
    triggeredBy: "Dana Patel",
    commitSha: "9988776",
    message: "Kafka consumer rebalance fix",
  },
  {
    id: "dep_896",
    projectId: "prj_checkout",
    projectName: "checkout-service",
    version: "v2.14.2",
    environment: "production",
    status: "success",
    riskScore: 30,
    riskLevel: "low",
    startedAt: "2026-07-23T11:00:00Z",
    finishedAt: "2026-07-23T11:07:00Z",
    durationSec: 420,
    triggeredBy: "CI Pipeline",
    commitSha: "5566778",
    message: "Patch inventory race",
  },
];

export const MOCK_HEALING_EVENTS: HealingEvent[] = [
  {
    id: "heal_41",
    projectId: "prj_payments",
    projectName: "payments-gateway",
    deploymentId: "dep_900",
    action: "restart",
    status: "completed",
    reason: "Readiness probe failures exceeded threshold",
    triggeredAt: "2026-07-25T05:30:00Z",
    completedAt: "2026-07-25T05:32:00Z",
    result: "Pods restarted; error rate returned to baseline",
  },
  {
    id: "heal_40",
    projectId: "prj_ml",
    projectName: "fraud-ml-api",
    deploymentId: "dep_898",
    action: "rollback",
    status: "completed",
    reason: "p99 latency spike after model flag enabled",
    triggeredAt: "2026-07-24T16:50:00Z",
    completedAt: "2026-07-24T16:55:00Z",
    result: "Rolled back to v0.8.3",
  },
  {
    id: "heal_39",
    projectId: "prj_ops",
    projectName: "ops-telemetry",
    deploymentId: "dep_897",
    action: "scale",
    status: "in_progress",
    reason: "Consumer lag above 50k messages",
    triggeredAt: "2026-07-25T09:05:00Z",
    result: "Scaling replicas 3 → 6",
  },
  {
    id: "heal_38",
    projectId: "prj_frontend",
    projectName: "storefront-web",
    deploymentId: "dep_899",
    action: "notify",
    status: "completed",
    reason: "CDN cache hit ratio dropped below 80%",
    triggeredAt: "2026-07-24T22:20:00Z",
    completedAt: "2026-07-24T22:20:30Z",
    result: "Slack alert delivered to #web-ops",
  },
];

export const MOCK_DASHBOARD: DashboardSummary = {
  totalProjects: MOCK_PROJECTS.length,
  totalDeployments: 162,
  successfulDeployments: 141,
  failedDeployments: 14,
  currentRiskScore: 46,
  currentRiskLevel: "medium",
  healthScore: 87,
  activeContainers: 38,
  successFailureSeries: [
    { date: "Jul 19", success: 8, failed: 1 },
    { date: "Jul 20", success: 11, failed: 0 },
    { date: "Jul 21", success: 9, failed: 2 },
    { date: "Jul 22", success: 12, failed: 1 },
    { date: "Jul 23", success: 10, failed: 3 },
    { date: "Jul 24", success: 14, failed: 1 },
    { date: "Jul 25", success: 7, failed: 2 },
  ],
  riskTrend: [
    { label: "Jul 19", value: 32 },
    { label: "Jul 20", value: 35 },
    { label: "Jul 21", value: 44 },
    { label: "Jul 22", value: 41 },
    { label: "Jul 23", value: 52 },
    { label: "Jul 24", value: 49 },
    { label: "Jul 25", value: 46 },
  ],
  recentActivity: [
    {
      id: "act_1",
      type: "deployment",
      title: "checkout-service deployed",
      description: "v2.14.3 landed in production",
      timestamp: "2026-07-25T08:02:00Z",
      projectName: "checkout-service",
      status: "success",
    },
    {
      id: "act_2",
      type: "healing",
      title: "Restart completed",
      description: "payments-gateway recovered after probe failures",
      timestamp: "2026-07-25T05:32:00Z",
      projectName: "payments-gateway",
      status: "completed",
    },
    {
      id: "act_3",
      type: "risk",
      title: "Risk elevated",
      description: "ops-telemetry scored critical (82)",
      timestamp: "2026-07-25T04:10:00Z",
      projectName: "ops-telemetry",
    },
    {
      id: "act_4",
      type: "analysis",
      title: "Repository analyzed",
      description: "Stack and dependency graph refreshed",
      timestamp: "2026-07-24T21:05:00Z",
      projectName: "storefront-web",
    },
    {
      id: "act_5",
      type: "infra",
      title: "Manifests generated",
      description: "Kubernetes + Actions artifacts updated",
      timestamp: "2026-07-24T19:40:00Z",
      projectName: "fraud-ml-api",
    },
  ],
  recentHealing: MOCK_HEALING_EVENTS.slice(0, 3),
  recentDeployments: MOCK_DEPLOYMENTS.slice(0, 5),
};

export const MOCK_ANALYSIS: Record<string, AnalysisResult> = {
  prj_checkout: {
    projectId: "prj_checkout",
    projectName: "checkout-service",
    analyzedAt: "2026-07-25T08:12:00Z",
    languages: [
      { name: "TypeScript", percent: 78 },
      { name: "JavaScript", percent: 12 },
      { name: "SQL", percent: 10 },
    ],
    frameworks: ["Express", "Prisma", "Zod"],
    dependencies: [
      { name: "express", version: "4.21.2", risk: "low" },
      { name: "prisma", version: "6.1.0", risk: "low" },
      { name: "lodash", version: "4.17.21", risk: "medium" },
    ],
    structure: [
      { path: "src/", type: "dir", note: "Application source" },
      { path: "src/modules/", type: "dir", note: "Domain modules" },
      { path: "prisma/", type: "dir", note: "Schema & migrations" },
      { path: "Dockerfile", type: "file" },
    ],
    recommendations: [
      "Pin transitive dependency versions in lockfile audits",
      "Add readiness probe targeting /health/ready",
      "Split migrations job from app container startup",
    ],
  },
};

export const MOCK_RISK: Record<string, RiskPrediction> = {
  prj_payments: {
    projectId: "prj_payments",
    projectName: "payments-gateway",
    score: 67,
    level: "high",
    modelVersion: "risk-v0.3.1",
    assessedAt: "2026-07-25T05:15:00Z",
    factors: [
      {
        name: "Change blast radius",
        impact: 0.28,
        explanation: "Shared settlement library touched by this release",
      },
      {
        name: "Recent failure rate",
        impact: 0.22,
        explanation: "2 failed deploys in last 7 days",
      },
      {
        name: "Test coverage delta",
        impact: 0.17,
        explanation: "Coverage dropped 4% on critical paths",
      },
    ],
    history: [
      { date: "Jul 19", score: 48 },
      { date: "Jul 20", score: 51 },
      { date: "Jul 21", score: 55 },
      { date: "Jul 22", score: 60 },
      { date: "Jul 23", score: 63 },
      { date: "Jul 24", score: 70 },
      { date: "Jul 25", score: 67 },
    ],
  },
};

export const MOCK_INFRA: InfraArtifact[] = [
  {
    id: "art_df",
    projectId: "prj_checkout",
    type: "dockerfile",
    name: "Dockerfile",
    updatedAt: "2026-07-24T19:40:00Z",
    preview: `FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY package*.json ./
RUN npm ci --omit=dev
EXPOSE 4000
CMD ["node", "dist/index.js"]`,
  },
  {
    id: "art_k8s",
    projectId: "prj_checkout",
    type: "kubernetes",
    name: "deployment.yaml",
    updatedAt: "2026-07-24T19:40:00Z",
    preview: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout-service
spec:
  replicas: 3
  selector:
    matchLabels:
      app: checkout-service
  template:
    metadata:
      labels:
        app: checkout-service
    spec:
      containers:
        - name: api
          image: acme/checkout-service:v2.14.3
          ports:
            - containerPort: 4000
          readinessProbe:
            httpGet:
              path: /health
              port: 4000`,
  },
  {
    id: "art_ci",
    projectId: "prj_checkout",
    type: "github-actions",
    name: "ci-deploy.yml",
    updatedAt: "2026-07-24T19:40:00Z",
    preview: `name: CI Deploy
on:
  push:
    branches: [main]
jobs:
  build-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm test
      - run: npm run build`,
  },
];

export const MOCK_MONITORING: MonitoringMetric[] = [
  { name: "Request rate", value: 1240, unit: "req/min", trend: 4.2, status: "healthy" },
  { name: "Error rate", value: 0.8, unit: "%", trend: -0.3, status: "healthy" },
  { name: "p99 latency", value: 312, unit: "ms", trend: 12.1, status: "degraded" },
  { name: "CPU utilization", value: 61, unit: "%", trend: 2.4, status: "healthy" },
  { name: "Memory utilization", value: 74, unit: "%", trend: 5.0, status: "degraded" },
  { name: "Pod restarts", value: 2, unit: "24h", trend: 0, status: "healthy" },
];

export const MOCK_SETTINGS: SettingsProfile = {
  organization: "Acme Platform Ops",
  timezone: "Asia/Kolkata",
  defaultEnvironment: "production",
  notificationsEmail: true,
  notificationsSlack: true,
  autoHealEnabled: true,
  riskThreshold: 70,
};

export function getMockProject(id: string): Project | undefined {
  return MOCK_PROJECTS.find((p) => p.id === id);
}

export function getMockDeployment(id: string): Deployment | undefined {
  return MOCK_DEPLOYMENTS.find((d) => d.id === id);
}

export function getMockAnalysis(projectId: string): AnalysisResult {
  return (
    MOCK_ANALYSIS[projectId] ?? {
      projectId,
      projectName: getMockProject(projectId)?.name ?? "Unknown project",
      analyzedAt: new Date().toISOString(),
      languages: [{ name: "Unknown", percent: 100 }],
      frameworks: [],
      dependencies: [],
      structure: [],
      recommendations: ["Run a full repository analysis to populate this view."],
    }
  );
}

export function getMockRisk(projectId: string): RiskPrediction {
  const project = getMockProject(projectId);
  return (
    MOCK_RISK[projectId] ?? {
      projectId,
      projectName: project?.name ?? "Unknown project",
      score: project?.riskScore ?? 40,
      level: project?.riskLevel ?? "medium",
      modelVersion: "risk-v0.3.1",
      assessedAt: new Date().toISOString(),
      factors: [
        {
          name: "Baseline risk",
          impact: 0.4,
          explanation: "Derived from mock project risk score",
        },
      ],
      history: [
        { date: "Jul 21", score: 36 },
        { date: "Jul 22", score: 38 },
        { date: "Jul 23", score: 40 },
        { date: "Jul 24", score: 42 },
        { date: "Jul 25", score: project?.riskScore ?? 40 },
      ],
    }
  );
}
