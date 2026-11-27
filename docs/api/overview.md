# API overview

The Express API is served by `apps/api` on port `4000`. Application routes are mounted at `/api` (not `/api/v1`); the root health check is `/health`. Protected routes require `Authorization: Bearer <access-token>` unless noted. Role checks apply to write operations as described below.

The Python services are internal dependencies. Their health and OpenAPI pages are useful for local diagnostics, but business routes should be called through the Express API.

## Express API route groups

| Method | Path | Access | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | API liveness |
| `GET` | `/api/health` | Public | API health alias |
| `POST` | `/api/auth/register` | Public, rate-limited | Register a user |
| `POST` | `/api/auth/login` | Public, rate-limited | Sign in and receive an access token |
| `GET` | `/api/auth/me` | JWT | Current user |
| `GET`, `POST` | `/api/projects` | JWT | List/create projects |
| `GET` | `/api/projects/:id` | JWT | Project detail |
| `POST` | `/api/projects/:id/analyze` | JWT | Analyze repository |
| `GET` | `/api/projects/:id/health` | JWT | Health summary |
| `GET` | `/api/projects/:id/metrics` | JWT | Metrics JSON or Prometheus text (`?format=prometheus`) |
| `GET` | `/api/projects/:id/health-history` | JWT | Health history |
| `POST` | `/api/deployments` | ADMIN/DEVELOPER | Create a deployment |
| `GET` | `/api/deployments`, `/api/deployments/:id` | JWT | List or view deployments |
| `GET` | `/api/deployments/:id/risk` | JWT | Prediction, policy, model evidence, explanation and history |
| `POST` | `/api/deployments/:id/approve` | ADMIN/DEVELOPER | Approve a deployment |
| `POST` | `/api/deployments/:id/rollback` | ADMIN/DEVELOPER | Request rollback |
| `POST` | `/api/deployments/:id/auto-rollback` | JWT | Request a rollback simulation |
| `POST` | `/api/deployments/:id/mark-stable` | ADMIN/DEVELOPER | Mark a verified deployment stable |
| `GET` | `/api/projects/:id/rollbacks` | JWT | Read rollback history |
| `POST`, `DELETE` | `/api/rag/:projectId/index` | JWT + project access | Index/re-index or delete project vectors |
| `GET` | `/api/rag/:projectId/status` | JWT + project access | Read index status |
| `POST` | `/api/ai/chat` | JWT | Copilot conversation |
| `GET` | `/api/ai/conversations` | JWT | List conversations |
| `GET`, `DELETE` | `/api/ai/conversations/:id` | JWT + conversation ownership | Read or delete a conversation |
| `GET` | `/api/ai/health` | JWT | AI, LLM configuration and vector-store status |
| `POST` | `/api/incidents/investigate` | JWT + project access | Generate an evidence-grounded incident report |
| `GET`, `POST` | `/api/projects/:id/healing/agentic-runs` | JWT + project access; start requires ADMIN/DEVELOPER | Start or list agentic runs |
| `POST` | `/api/projects/:id/healing/agentic-runs/:runId/approval` | ADMIN | Approve or deny a pending run |
| `POST` | `/api/projects/:id/healing/evaluate` | JWT | Evaluate rule-based healing policy (simulation) |
| `GET`, `PUT` | `/api/projects/:id/healing/rules` | JWT | Read/update rule settings |
| `GET` | `/api/projects/:id/healing/events` | JWT | Healing audit history |
| `GET` | `/api/evaluations/runs` | JWT | Read validated evaluation aggregates |
| `POST` | `/api/projects/:projectId/infrastructure/generate` | ADMIN/DEVELOPER | Generate template-based infrastructure |
| `POST` | `/api/projects/:projectId/infrastructure/generate-ai` | ADMIN/DEVELOPER | Generate AI-assisted infrastructure |
| `GET` | `/api/projects/:projectId/infrastructure/history` | JWT | List generation history |

`/api/internal/agentic-healing/execute` and `/verify` are internal API callbacks protected by agentic service authentication. They are not user-facing recovery endpoints. Route authentication is not by itself a complete tenant-isolation guarantee; review resource-level authorization before exposing the API to multiple untrusted tenants.

## Python service routes

### ML service (`http://localhost:8000`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Model service health |
| `POST` | `/predict-risk` | Predict deployment-failure probability |
| `POST` | `/train` | Train/evaluate and activate a candidate model |
| `GET` | `/v1/model/info` | Active model metadata |
| `GET` | `/docs` | Local OpenAPI documentation |

### AI service (`http://localhost:8001`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/ai/health` | AI/LLM/vector-store status; unauthenticated for health probes |
| `POST` | `/api/ai/chat` | Copilot response |
| `POST` | `/api/ai/explain-risk` | Narrative explanation of an existing ML result |
| `POST` | `/api/ai/investigate-incident` | Evidence-grounded incident report |
| `POST` | `/api/ai/generate-infrastructure` | AI infrastructure generation |
| `POST` | `/api/ai/analyze-repository` | Repository-analysis endpoint |
| `POST`, `GET`, `DELETE` | `/api/rag/*` | Index, retrieve, status and delete vector data |
| `POST` | `/api/agentic-healing/runs` | Start internal LangGraph workflow |
| `POST` | `/api/agentic-healing/runs/{run_id}/approval` | Resume internal workflow with approval |
| `GET` | `/docs` | OpenAPI documentation |

AI and RAG business requests require `X-AI-Service-Token`; agentic workflow requests use `X-Agentic-Internal-Token`. The same respective secret must be configured on both communicating services. AI-backed operations fail with an explicit configuration/service error when required settings are absent.

## Trust and data notes

- The ML output is authoritative. The LLM only provides narrative and recommendations.
- Incident investigation reports hypotheses, not confirmed causes; source availability and mock telemetry warnings are returned with the report.
- Agentic recovery is simulation-first; no live runtime adapters are configured.
- The project monitoring service currently generates mock telemetry when no real health record exists. Do not treat those metrics as production observations.
- For request/response schemas, consult the service OpenAPI pages and validators in `apps/api` and `apps/ai-service`.
