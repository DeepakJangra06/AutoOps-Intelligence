# AutoOps Intelligence — Architecture

This document describes the current repository and local runtime. It distinguishes implemented application paths from external integrations that still require adapters.

## Repository layout

```text
apps/
  web/                 React + Vite + TypeScript frontend
  api/                 Express + TypeScript API, Prisma repositories and workflows
  ml-service/          FastAPI prediction and model-management service
  ai-service/          FastAPI LLM, RAG, incident and LangGraph service
packages/
  shared-types/        Shared frontend/API types
  config/              Shared TypeScript configuration
evaluation/             Dataset contracts and evaluation runners
infrastructure/
  docker/              Dockerfiles for web, API, ML and AI services
  monitoring/          Prometheus scrape and Grafana provisioning
  kubernetes/           Partial manifests (not yet a complete AI deployment)
docs/                   API, workflow, security and operations documentation
```

## Runtime topology

```text
React browser
    │ user JWT
    ▼
Express API ─────► PostgreSQL
    ├─────────────► ML FastAPI service (risk prediction)
    ├── shared token ─► AI FastAPI service (LLM/RAG/incident/LangGraph)
    │                       │
    │                       └── ChromaDB (persistent vectors)
    ├─────────────► Prometheus-compatible metrics endpoints
    └─────────────► evaluation aggregate result files

Prometheus ──────► configured scrape targets
Grafana ─────────► Prometheus
```

The browser uses the Express API at `http://localhost:4000`; it does not call internal Python service business endpoints directly. Public API routes are mounted under `/api`, with `/health` as the root health check. Service-to-service authentication uses `AI_SERVICE_INTERNAL_TOKEN` for AI/RAG requests and `AGENTIC_HEALING_INTERNAL_TOKEN` for agentic recovery calls.

## Main request workflows

### Project analysis and deployment risk

1. A user registers or signs in; the frontend sends the access JWT on protected requests.
2. The user creates a project from a repository URL and requests analysis.
3. A deployment request is evaluated by the existing ML model in `apps/ml-service`.
4. The API returns the model score, risk band, policy action, model version, and available feature evidence.
5. When available, `apps/ai-service` explains the prediction separately. LLM text does not change model output or imply unobserved feature importance.

Risk cutoffs default to low `0–30`, medium `31–70`, and high `71–100`; the API/ML services read `RISK_LOW_MAX` and `RISK_MEDIUM_MAX`.

### RAG and Copilot

1. A user requests indexing for an authorized project.
2. The API sends repository indexing/retrieval operations to the AI service with its internal token.
3. The AI service chunks repository files, obtains embeddings, and stores vectors in ChromaDB.
4. Copilot can retrieve project-scoped chunks and provide a grounded answer. Indexing and LLM calls require the configured provider key.

### Incident investigation

The API gathers available health/metric summaries, deployment and rollback history, and pipeline log evidence. The user may attach application logs and Docker/Kubernetes status. Without dedicated connectors, these sources are not collected live and the report marks them unavailable or operator-provided. The AI service returns symptoms, cited evidence, possible-cause hypotheses, confidence/uncertainty, recommendations, and verification steps. This investigation endpoint is read-only and does not execute recovery actions.

### Self-healing

There are two distinct workflows:

- The rule-based engine compares health telemetry with configured rules, deduplicates within cooldowns, and records simulated outcomes.
- The LangGraph workflow investigates evidence, proposes one allowlisted action, validates policy, requests administrator approval, calls the API executor, verifies health, and records its report/audit state.

Agentic recovery starts in simulation mode. Live container restart, rollback, scale, and notification adapters are not configured; attempts to use live mode fail closed. See [docs/SELF_HEALING.md](./docs/SELF_HEALING.md).

## Local Compose services

The main Compose file runs PostgreSQL, API, web, ML service, AI service, ChromaDB, Prometheus, and Grafana. Named volumes persist PostgreSQL, ML artifacts, Chroma vectors, Prometheus data, and Grafana state. Use [docs/DOCKER.md](./docs/DOCKER.md) for startup and migration instructions.

## State and observability boundaries

- PostgreSQL stores application records and recovery/audit events.
- ChromaDB stores RAG vectors; a named volume is configured in Compose.
- Evaluation inputs are separate synthetic/real JSONL datasets. Evaluators write measured aggregate JSON results; no results are created merely by opening the dashboard.
- The monitoring service can generate mock telemetry. Records carry `isMock`; Prometheus-compatible output is not proof of real production telemetry.
- Docker and Kubernetes incident evidence is currently supplied by the operator. Kubernetes manifests do not yet deploy AI service or ChromaDB.

## Security boundaries

- User-facing API routes require a JWT except explicitly public registration/login/health routes.
- Internal AI/RAG and agentic routes require separate shared secrets; never expose them in Vite environment variables or the browser.
- Project ownership is checked for user-scoped RAG operations.
- Recovery actions are allowlisted, policy-checked, approval-gated, and audited. No arbitrary shell execution is part of the agentic executor.
- Use [docs/security.md](./docs/security.md) before exposing any service outside a local development environment.
