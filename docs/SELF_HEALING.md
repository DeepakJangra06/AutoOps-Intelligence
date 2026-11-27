# Self-healing and controlled recovery

AutoOps currently has two distinct recovery-related workflows. Both are development-stage capabilities; the rule-based workflow records simulated outcomes, and the LangGraph executor has no live runtime adapters.

## 1. Rule-based evaluation

The Express API evaluates project health telemetry against configurable per-process rules, applies an action cooldown, and records an audit event. Default rules include high error rate, container restarts, CPU pressure, low health score, and high memory pressure.

Routes (bearer JWT and project access required):

- `POST /api/projects/:id/healing/evaluate`
- `GET /api/projects/:id/healing/events`
- `GET /api/projects/:id/healing/rules`
- `PUT /api/projects/:id/healing/rules`

The rule manager keeps custom rule settings in process memory; they are not durable across API restarts. The rule engine's safe-simulation mode is enabled in the current implementation. Audit output can describe simulated Kubernetes operations, but no such command is run. `COMPLETED` on a rule event means the simulation path completed, not that a live service was remediated.

## 2. LangGraph agentic workflow

Start or list a workflow:

- `POST /api/projects/:id/healing/agentic-runs` — ADMIN or DEVELOPER
- `GET /api/projects/:id/healing/agentic-runs` — authenticated project access
- `POST /api/projects/:id/healing/agentic-runs/:runId/approval` — ADMIN only

The API gathers available health/metric summaries, recent deployment and rollback records, and deployment pipeline logs. Application logs can be supplied by the operator. Evidence gaps and mock telemetry are carried into the workflow.

The workflow is:

1. Monitoring agent evaluates the supplied alert and health fields.
2. Investigation agent summarizes supplied metrics, logs, deployment history, and prior incidents.
3. Root-cause agent produces evidence-cited hypotheses; these are not confirmed causes.
4. Recovery planner proposes one allowlisted action.
5. Policy validation checks role, target, deployment stability, telemetry provenance, and scale limits.
6. Approval node waits for an administrator decision.
7. API executor validates the approved action and idempotency/audit state.
8. Verification checks available health telemetry after the executor response.
9. Incident reporter stores workflow status, findings, proposal, result, verification, and audit history.

Every action currently requires administrator approval. Allowed actions are `RESTART_CONTAINER`, `ROLLBACK_DEPLOYMENT`, `SCALE_SERVICE`, and `NOTIFY_ADMIN`. Shell commands are not an allowed operation.

## Simulation and live execution

`AGENTIC_HEALING_SIMULATION_MODE` defaults to `true`. A simulated execution returns `executed: false`; it must not be reported as a successful real recovery. Verification with mock telemetry returns unavailable rather than claiming recovery.

Live mode is not currently supported: container, deployment, scale, and notification adapters are absent. An attempt to execute in live mode fails closed with an adapter-unavailable error. Keep simulation enabled until adapters, authorization, idempotency, verification, observability, and operational approvals are implemented and tested.

The `AGENTIC_HEALING_MAX_REPLICAS` setting bounds a scale proposal (default `10`). The API and AI service authenticate callbacks with the same `AGENTIC_HEALING_INTERNAL_TOKEN`, separate from `AI_SERVICE_INTERNAL_TOKEN`.

## Persistence and limitations

- The API records agentic run/audit data in the existing self-healing event store.
- LangGraph approval checkpoints use an in-memory checkpointer. Restarting the AI service while approval is pending can make the run impossible to resume; the API records a failure/escalation.
- There are no live Docker or Kubernetes status collectors. The operator may provide status evidence to incident investigation, but unprovided status is not inferred.
- Current monitoring can be mock. Mock evidence is not sufficient to authorize live recovery.
- The incident investigation endpoint only recommends actions; it is separate from the recovery workflow and never executes its recommendations.

## UI

The authenticated Healing page shows workflow status, findings, approval requests, and recovery history. It can fall back to demo events if its API calls fail; treat those values as presentation-only, not persisted audit records. The Incidents page presents investigation evidence and recommendations; opening an investigation does not start recovery automatically.
