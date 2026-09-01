# Comprehensive Testing Strategy: AutoOps Intelligence

## 1. Executive Summary

AutoOps Intelligence is an AI-powered predictive and self-healing DevOps automation platform. Because the platform automates critical production operations—including CI/CD pipelines, pre-deployment risk gating, runtime health monitoring, self-healing remediation, and cluster rollbacks—the testing strategy prioritizes **correctness, safety invariants, fail-safe degradation, and idempotency**.

This document outlines the multi-tiered testing architecture across all platform layers, details the validation matrix for the **12 Critical Business Scenarios**, specifies test coverage reporting, and defines quality gates.

---

## 2. Testing Pyramid & Architecture

```mermaid
flowchart TD
    subgraph E2E_DevOps ["E2E & DevOps Validation (Top)"]
        CS["12 Critical Scenario Tests"]
        DV["Docker & Kubernetes Manifest Tests"]
        CI["CI/CD Workflow Validation"]
    end

    subgraph Integration_API ["Integration & API Layer (Middle)"]
        API["REST API Contract & RBAC Tests"]
        INT["Prisma DB & Fallback Storage Tests"]
        ML_EVAL["ML Model Performance & Evaluation Tests"]
    end

    subgraph Unit_Component ["Unit & Component Layer (Foundation)"]
        BE_UNIT["Backend State Machine & Scoring Tests"]
        FE_COMP["Frontend Component & Auth Flow Tests"]
        ML_UNIT["Feature Engineering & Schema Validation Tests"]
    end

    E2E_DevOps --> Integration_API
    Integration_API --> Unit_Component
```

---

## 3. Layer-by-Layer Testing Specifications

### 3.1 Backend Testing Suite (`apps/api`)

#### A. Unit Testing
- **Deployment State Machine (`DeploymentStateMachine.ts`)**:
  - Validates strict deterministic state transitions: `PENDING -> QUEUED -> RUNNING -> SUCCESS / FAILED / ROLLED_BACK / APPROVAL_REQUIRED`.
  - Rejects invalid illegal transitions (e.g. `PENDING -> ROLLED_BACK` or `SUCCESS -> QUEUED`).
- **Health Scoring Algorithm (`healthScoring.ts`)**:
  - Computes weighted penalty deductions for error rate, excess latency ($>100\text{ms}$), CPU/memory pressure ($>70\%$), and pod restarts.
  - Guarantees health score bounded in $[0, 100]$ with appropriate status categorization (`healthy`, `degraded`, `unhealthy`).
- **Self-Healing Rule Decision Engine (`selfHealingRules.ts`, `selfHealingEngine.ts`)**:
  - Evaluates comparison operators (`>`, `<`, `>=`, `<=`, `==`) across metrics.
  - Idempotency guard: enforces cooldown periods preventing repeated action execution for identical incidents.
- **Rollback Engine & Loop Guard (`rollbackEngine.ts`)**:
  - Stable release identification by checking explicit `isStable: true` flags and fallback latest `SUCCESS` deployments.
  - Rollback Loop Guard algorithm detecting $\ge 3$ rollbacks within a 30-minute window ($1800\text{s}$).

#### B. Integration Testing
- **ML Service Client & Graceful Downtime Fallback (`mlService.client.ts`)**:
  - Fast timeout ($500\text{ms}$) on unreachable endpoint or HTTP 5xx responses.
  - Automatic fallback to rule-based risk evaluation without raising unhandled exceptions or blocking the API.
- **Database Graceful Resilience**:
  - In-memory fallback caching when PostgreSQL connection is down or times out.

#### C. REST API Contract & Security Testing
- **Authentication & RBAC**: JWT token validation, missing Authorization header rejection (HTTP 401), role unauthorized rejection (HTTP 403).
- **Deployment Routes**: Validation schemas for deployment creation, risk retrieval, approval overrides, and manual/auto rollback.
- **Monitoring & Prometheus Routes**: Validates Prometheus exposition format output on `GET /api/projects/:id/metrics?format=prometheus`.

---

### 3.2 Frontend Testing Suite (`apps/web`)

#### A. Component Testing
- **`RiskScoreCard`**: Verifies dynamic color classes (`text-emerald-400`, `text-amber-400`, `text-rose-400`), percentage gauge display, and risk tier badges.
- **`Badges`**: Verifies `DeploymentStatusBadge` and `HealthStatusBadge` against all enum values.
- **`SimpleLineChart`**: Verifies rendering with empty datasets and populated time-series.

#### B. Page & View Testing
- **`DeploymentsPage`**: Search and status filter functionality, pagination, and trigger deployment modal.
- **`DeploymentDetailsPage`**: 10-step pipeline timeline, probation status badge, "Mark Stable" action, and "Trigger Auto-Rollback" button.
- **`HealingPage`**: Dynamic rule threshold updating, telemetry remediation simulator, and audit log accordion.
- **`MonitoringPage`**: Health summary cards, CPU/Memory resource gauges, and scrape URL copying.

#### C. Authentication Flow Testing
- **Route Guard**: Redirects unauthenticated users to `/login` with stored redirect intent.
- **Token Handling**: Persists authentication token in storage and cleans up on logout.

---

### 3.3 ML Service Testing Suite (`apps/ml-service`)

#### A. Data Schema & Input Validation
- Validates payload structure containing all 10 required features:
  `files_changed`, `lines_added`, `lines_deleted`, `test_failures`, `test_coverage`, `code_complexity`, `modules_affected`, `previous_deployment_failures`, `deployment_frequency`, `previous_rollback_count`.
- Rejects negative values, `NaN`, non-numeric types with HTTP 422 Unprocessable Entity.

#### B. Feature Engineering & Preprocessing
- Verifies scaling transformations (StandardScaler/MinMaxScaler) and calculated churn ratios.

#### C. Prediction & Inference SLAs
- Guarantees risk percentages $\in [0.0, 100.0]$, risk levels $\in \{\text{LOW}, \text{MEDIUM}, \text{HIGH}\}$, and recommendations $\in \{\text{AUTOMATIC\_DEPLOYMENT}, \text{MANUAL\_APPROVAL}, \text{BLOCK\_DEPLOYMENT}\}$.
- P95 response latency $\le 50\text{ms}$.

#### D. Model Evaluation & Drift Detection
- Validates model metrics against golden benchmark test sets ($\text{ROC-AUC} \ge 0.85$, $\text{Precision} \ge 0.80$, $\text{Recall} \ge 0.80$).

---

### 3.4 DevOps & Infrastructure Testing

#### A. Docker Build Validation
- Validates syntax and multi-stage build instructions for `apps/web/Dockerfile`, `apps/api/Dockerfile`, and `apps/ml-service/Dockerfile`.
- Ensures production images use unprivileged non-root users.

#### B. Kubernetes Manifest Generation Validation
- Validates generated Kubernetes manifests (`Deployment`, `Service`, `ConfigMap`, `HPA`, `Ingress`) for schema conformance, required port definitions, and resource limits.

#### C. CI/CD Pipeline Validation
- Validates GitHub Actions workflow `.github/workflows/ci.yml` syntax, trigger events, and dependency order.

---

## 4. The 12 Critical Business Scenarios Matrix

| # | Critical Scenario | Trigger Condition | System Behavior & Invariants | Automated Test Verification |
|---|---|---|---|---|
| **1** | **Successful Deployment** | Low risk ($<40\%$), all 10 pipeline steps pass | State transitions `PENDING -> RUNNING -> SUCCESS`. Deployment enters probation mode. | Verifies status is `SUCCESS` and probation / stable release tags are applicable. |
| **2** | **Failed Deployment** | Pipeline step fails (e.g. readiness probe timeout) | State transitions `RUNNING -> FAILED`. Diagnostic reason captured in audit log. | Verifies status is `FAILED`, `failureReason` populated, and auto-rollback becomes available. |
| **3** | **High-Risk Deployment** | ML risk score $\ge 70\%$ | Deployment gate intercepts release; status set to `APPROVAL_REQUIRED`. | Verifies automatic promotion is blocked until explicit admin approval. |
| **4** | **Medium-Risk Deployment** | ML risk score $40\% - 69\%$ | Warning advisory generated; requires developer review or canary rollout. | Verifies `recommendation === 'MANUAL_APPROVAL'` and risk level is `MEDIUM`. |
| **5** | **Automatic Rollback** | Deployment failure or severe post-deployment degradation | Engine discovers latest stable version, executes rollback commands, transitions status to `ROLLED_BACK`. | Verifies target version resolution, `status === 'ROLLED_BACK'`, and post-rollback health verification. |
| **6** | **Container Failure** | Pod restart count $> 2$ | Self-healing engine executes `RESTART_CONTAINER` action. | Verifies action is `RESTART_CONTAINER` and status is `COMPLETED` with simulation audit log. |
| **7** | **High CPU Pressure** | CPU usage $> 80\%$ | Self-healing engine executes `SCALE_UP` action ($2 \to 4$ replicas). | Verifies action is `SCALE_UP`, `triggerType === 'CPU_USAGE'`, and replica increase logged. |
| **8** | **High Error Rate** | 5xx error rate $> 10\%$ | Self-healing engine executes `ROLLBACK_DEPLOYMENT`. | Verifies action is `ROLLBACK_DEPLOYMENT`, triggering cluster rollback remediation. |
| **9** | **ML Service Unavailable** | ML API offline or response $>500\text{ms}$ | Client switches to deterministic rule-based fallback without throwing 500 error. | Verifies `is_fallback === true`, model version is `v1.0.0-fallback`, and valid prediction returned. |
| **10** | **Database Unavailable** | Postgres unreachable | Services use memory fallback cache; endpoints degrade gracefully without crash. | Verifies queries resolve with memory fallback records and API remains responsive. |
| **11** | **Duplicate Self-Healing Event** | Same incident triggered within cooldown period ($300\text{s}$) | Idempotency Guard checks active cooldown for `(projectId, action)`. | Verifies second event status is `SKIPPED` with reason `DUPLICATE_ACTION_COOLDOWN`. |
| **12** | **Rollback Loop Prevention** | $\ge 3$ rollbacks within $30\text{m}$ | Rollback Loop Guard halts auto-rollback to prevent infinite flap. | Verifies status is `LOOP_BLOCKED`, `loopBlocked === true`, and alert raised for manual intervention. |

---

## 5. Test Coverage Reporting & Tooling

### 5.1 Tooling Architecture

- **Backend (`apps/api`)**: Node.js built-in test runner with native v8 code coverage (`--experimental-test-coverage`).
- **Frontend (`apps/web`)**: TypeScript compiler check (`tsc --noEmit`) and component build testing.
- **ML Service (`apps/ml-service`)**: `pytest` and `pytest-cov` with coverage output.
- **DevOps / CI**: GitHub Actions automated pipeline validating all suites on pull requests and main pushes.

### 5.2 Quality Gates & Coverage Thresholds

| Scope | Metric | Target Threshold | Quality Gate Action |
|---|---|---|---|
| **Core State Machines** | Branch Coverage | $\ge 90\%$ | Build fails if unreachable branches exist |
| **Engines (Rollback, Self-Healing)** | Line Coverage | $\ge 95\%$ | Block PR if engine logic is untested |
| **ML Client Fallback Logic** | Line Coverage | $100\%$ | Strict zero-crash guarantee |
| **Critical Business Scenarios** | Scenario Pass Rate | $100\%$ (12/12) | Block release on any scenario failure |

---

## 6. Execution Commands

```bash
# Run all Backend unit, integration, and scenario tests
npm test -w @autoops/api

# Run Backend tests with coverage report
npm run test:coverage -w @autoops/api

# Run ML service tests with coverage
cd apps/ml-service && py -3 -m pytest tests/ -v --cov=app

# Run DevOps & Manifest Validation tests
npx tsx apps/api/src/engine/__tests__/devopsValidation.test.ts

# Full workspace lint and build validation
npm run lint:api
npm run lint:web
npm run build:api
npm run build:web
```
