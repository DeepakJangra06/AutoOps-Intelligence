# Automatic Deployment Rollback & Stable Release Lifecycle

## Abstract
This document outlines the architecture, policy triggers, rollback loop prevention algorithm, stable deployment lifecycle, and safe simulation mode execution for the **Automatic Deployment Rollback Engine** in AutoOps Intelligence.

---

## 1. The StableDeployment Concept & Lifecycle

To ensure resilient automated recovery, AutoOps manages a explicit `StableDeployment` tracking model:

```
 [New Release Request]
          │
          ▼
 ┌─────────────────┐
 │ Identify Stable │ ──> Reads previous `isStable: true` release revision metadata
 └─────────────────┘
          │
          ▼
 ┌─────────────────┐
 │ Pipeline Deploy │ ──> Executes 10-step build, security, and k8s deployment
 └─────────────────┘
          │
          ▼
 ┌─────────────────┐
 │ Health Monitor  │ ──> Evaluates error rate, latency, and readiness probes
 └─────────────────┘
          │
     ┌────┴───────────────────────────┐
     ▼                                ▼
[HEALTHY (5m window)]       [HEALTH DEGRADED / FAILURE]
     │                                │
     ▼                                ▼
[Mark `isStable: true`]     [Trigger Auto-Rollback Engine]
```

### Stabilization Rules
1. Before deploying a new version, the system identifies the active stable release (`isStable: true`) and links `previousStableId`.
2. A new deployment is **NOT** marked stable immediately upon pipeline completion.
3. After a successful release, the deployment enters a probation period. Only after a configurable health stabilization period (5 minutes of verified telemetry with Health Score $\ge 80$) is `markDeploymentStable(id)` called.

---

## 2. Rollback Triggers

Automatic rollback can be initiated by 5 operational triggers:

| Trigger Identifier | Category | Cause Description |
| :--- | :--- | :--- |
| `DEPLOYMENT_FAILURE` | Pipeline | Container deployment or readiness probe failure during execution. |
| `CRITICAL_HEALTH_DEGRADATION` | Monitoring | Application health score drops below critical threshold ($< 50$). |
| `HIGH_ERROR_RATE` | Telemetry | Runtime HTTP 5xx error rate exceeds configured threshold ($> 10\%$). |
| `FAILED_HEALTH_CHECK` | Probes | Post-deployment HTTP readiness check fails. |
| `SELF_HEALING_ENGINE` | Decision Engine | Self-healing decision engine evaluated a `ROLLBACK_DEPLOYMENT` action. |

---

## 3. Rollback Loop Prevention Guard

> [!WARNING]
> **Rollback Flapping Protection**:
> If a application experiences repeated deployment failures (e.g. broken dependencies or database migration mismatch), repeating automated rollbacks endlessly can cause cluster instability.
> 
> **Algorithmic Rule**:
> If $\ge 3$ rollbacks occur within a rolling 30-minute window ($1800\text{s}$), the engine automatically **HALTS** automatic rollbacks:
> - Sets event `status: "LOOP_BLOCKED"`.
> - Sets `loopBlocked: true`.
> - Dispatches high-priority incident alert requiring developer manual intervention (`REQUIRE_MANUAL_INTERVENTION`).

---

## 4. Safe Simulation Mode & Audit Logging

In development environments (`DEPLOYMENT_MODE=local` / `HEALING_MODE=safe_simulation`):
- Cluster rollback commands (`kubectl rollout undo deployment/app --to-revision=...`) are simulated.
- Complete step-by-step audit logs and unique event IDs are generated and persisted in the `RollbackEvent` database table.

---

## 5. REST APIs

- `POST /api/deployments/:id/auto-rollback`: Triggers automated rollback workflow for a target deployment.
- `GET /api/projects/:id/rollbacks`: Lists rollback history, audit logs, and loop guard status for a project.
- `POST /api/deployments/:id/mark-stable`: Marks a deployment as `isStable: true` after post-deployment health verification.
