# Self-Healing Engine Architecture & Decision Logic

## Abstract
This document outlines the architecture, policy rule evaluation, action deduplication, audit logging, and safe simulation mode execution for the **Self-Healing Engine** in AutoOps Intelligence.

---

## 1. Corrective Healing Actions

The Self-Healing Engine can select 6 automated corrective actions depending on the severity and nature of detected application abnormalities:

| Action Identifier | Category | Remediation Behavior |
| :--- | :--- | :--- |
| `RESTART_CONTAINER` | Resiliency | Performs a zero-downtime rolling restart of deployment pods. |
| `ROLLBACK_DEPLOYMENT` | Safety | Reverts current deployment to the previous stable release revision. |
| `SCALE_UP` | Performance | Increases container replica count to absorb traffic or CPU spikes. |
| `SCALE_DOWN` | Resource | Decreases replica count when resource pressure normalizes. |
| `MARK_DEPLOYMENT_UNHEALTHY` | Observability | Updates target deployment status to `FAILED`/`UNHEALTHY` in registry. |
| `REQUIRE_MANUAL_INTERVENTION` | Guardrail | Escalates high-severity incidents to developers via alerts. |

---

## 2. Configurable Remediation Rules

The engine evaluates telemetry signals against configurable rule definitions:

```json
[
  {
    "id": "rule_error_rate_rollback",
    "name": "Rollback on High Error Rate",
    "triggerType": "ERROR_RATE",
    "comparator": ">",
    "threshold": 10.0,
    "action": "ROLLBACK_DEPLOYMENT",
    "cooldownSeconds": 300,
    "enabled": true
  },
  {
    "id": "rule_container_restarts",
    "name": "Restart Container on Crash Loop",
    "triggerType": "CONTAINER_RESTARTS",
    "comparator": ">",
    "threshold": 2.0,
    "action": "RESTART_CONTAINER",
    "cooldownSeconds": 180,
    "enabled": true
  },
  {
    "id": "rule_high_cpu_scale_up",
    "name": "Scale Up on Sustained CPU Pressure",
    "triggerType": "CPU_USAGE",
    "comparator": ">",
    "threshold": 80.0,
    "action": "SCALE_UP",
    "cooldownSeconds": 300,
    "enabled": true
  },
  {
    "id": "rule_low_health_score",
    "name": "Rollback on Critical Low Health Score",
    "triggerType": "HEALTH_SCORE",
    "comparator": "<",
    "threshold": 40.0,
    "action": "ROLLBACK_DEPLOYMENT",
    "cooldownSeconds": 300,
    "enabled": true
  },
  {
    "id": "rule_high_memory_manual",
    "name": "Require Manual Intervention on Memory Exhaustion",
    "triggerType": "MEMORY_USAGE",
    "comparator": ">",
    "threshold": 90.0,
    "action": "REQUIRE_MANUAL_INTERVENTION",
    "cooldownSeconds": 600,
    "enabled": true
  }
]
```

---

## 3. Decision Engine Workflow & Action Deduplication

```
[Monitoring Telemetry] ──> [Rule Evaluator] ──> [Deduplication Cooldown Check]
                                                      │
                                                      ├──> [Within Cooldown?] ──> Log `SKIPPED` (Idempotency)
                                                      │
                                                      └──> [New Trigger?] ──> Create `SelfHealingEvent` (CUID)
                                                                                    │
                                                                                    └──> Execute in SAFE SIMULATION MODE ──> Log Audit Trail
```

### Idempotency & Deduplication Guard
To prevent rapid flapping or cascading duplicate actions, the engine checks if an identical action was executed for the project within the rule's `cooldownSeconds` window.
If a duplicate action is detected within cooldown, the event is created with:
- `status`: `"SKIPPED"`
- `result.skippedReason`: `"DUPLICATE_ACTION_COOLDOWN_300S"`

---

## 4. Safe Simulation Mode vs Production Mode

> [!IMPORTANT]
> **Safe Simulation Mode**:
> In development environments (`HEALING_MODE=safe_simulation`), destructive Kubernetes mutation commands (pod deletions, rollbacks, replica scaling) are **simulated**.
> The decision engine generates unique CUID event IDs, logs complete step-by-step audit trails, and returns simulated execution summaries without risking cluster instability.

---

## 5. REST APIs

- `POST /api/projects/:id/healing/evaluate`: Ingests telemetry, evaluates rules, executes remediation, and returns triggered event logs.
- `GET /api/projects/:id/healing/events`: Lists historical `SelfHealingEvent` audit records.
- `GET /api/projects/:id/healing/rules`: Retrieves active configurable rules for a project.
- `PUT /api/projects/:id/healing/rules`: Updates configurable rule thresholds.
