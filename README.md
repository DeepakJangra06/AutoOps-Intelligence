# AutoOps Intelligence

AutoOps Intelligence is a development-stage DevOps platform that brings together deployment-risk prediction, project analysis, AI-assisted investigation, monitoring, recovery workflows, and evaluation dashboards. It is a monorepo with a React frontend, a Node.js API, Python ML and AI services, PostgreSQL, ChromaDB, and an optional Prometheus/Grafana stack.

> **Operational status:** monitoring values may be synthetic and are labeled as mock; Docker/Kubernetes status and application logs are supplied by the operator unless connected separately. Some UI screens also have demo fallbacks when API calls fail; notably, Healing may show mock history. Agentic recovery defaults to simulation and no live recovery adapters are currently configured. The Kubernetes manifests do not yet include the AI service or ChromaDB. Do not treat this repository as a production-ready deployment without completing those integrations and reviewing the security guidance.

## What the platform does

- **Projects and repository analysis:** register projects by repository URL and inspect detected project metadata.
- **Deployment risk:** the ML service estimates failure probability from deployment features. Risk thresholds are configurable; the LLM adds a separate explanation and recommendations but cannot change the prediction.
- **Infrastructure generation:** request infrastructure artifacts using repository context and review generated output before using it.
- **RAG and Copilot:** index repository content in ChromaDB and ask project-scoped questions through the Copilot UI.
- **Monitoring:** view health summaries and Prometheus-compatible metrics. Synthetic telemetry is clearly identified and is not production evidence.
- **Incident investigation:** combine available health and deployment evidence with operator-provided logs and container/pod status. Reports distinguish observations from unconfirmed hypotheses and recommend actions without executing them.
- **Self-healing:** evaluate configurable rules or run a LangGraph workflow. Actions are allowlisted, audited, and approval-gated; the current executor simulates actions only.
- **Evaluation:** compute metrics from explicitly labeled datasets and display measured aggregate results. No benchmark results or synthetic defaults are presented as measured results.

## Architecture

```text
Browser (React/Vite or Nginx)
  └── Express API (/api; JWT authentication)
       ├── PostgreSQL (users, projects, deployments, workflow/audit data)
       ├── ML service (deployment failure prediction)
       ├── AI service (Copilot, explanations, incident reports, LangGraph)
       │    └── ChromaDB (persistent RAG vectors)
       ├── Prometheus-compatible metrics endpoint
       └── evaluation/results (validated aggregate result files)

Prometheus ──scrapes──> API metrics and ML health
Grafana ──reads──> Prometheus
```

The browser calls the Express API, not the Python services directly. The API forwards AI/RAG requests using `X-AI-Service-Token`; agentic workflow requests use the separate `AGENTIC_HEALING_INTERNAL_TOKEN`. See [ARCHITECTURE.md](./ARCHITECTURE.md) and [docs/security.md](./docs/security.md).

## Prerequisites

For the full Compose stack:

- Docker Desktop or another Docker Engine with Compose v2
- Git
- An OpenAI API key for LLM-backed features (optional for service startup; required for those operations)

For running services directly on the host:

- Node.js 20+ and npm
- Python 3.12+ (Windows: `py` launcher)
- PostgreSQL, or Docker for PostgreSQL

## Quick start: complete local stack

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

   On macOS/Linux: `cp .env.example .env`.

2. Generate two different random internal tokens. For each token, run:

   ```powershell
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

   Put one value in `AI_SERVICE_INTERNAL_TOKEN` and the other in `AGENTIC_HEALING_INTERNAL_TOKEN` in `.env`. Compose passes each shared value to the API and AI service. Do not use the example JWT values outside local development; set a strong `JWT_ACCESS_SECRET`. Refresh-token variables are present in the template but are not currently validated by the API.

3. Set `OPENAI_API_KEY` in `.env` to enable LLM-backed operations. Keep `AGENTIC_HEALING_SIMULATION_MODE=true`.

4. Validate and start the services:

   ```powershell
   docker compose config --quiet
   docker compose up --build -d
   ```

   Compose starts PostgreSQL, the API, ML and AI services, ChromaDB, the web app, Prometheus, and Grafana. ChromaDB data is stored in the `autoops_chroma_data` volume.

5. Apply the database migrations:

   ```powershell
   docker compose exec api npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
   ```

6. Open [http://localhost:5173](http://localhost:5173), register an account, and sign in. The application does not ship with a demo user.

7. Confirm service health:

   | Service | URL |
   |---|---|
   | Web app | [http://localhost:5173](http://localhost:5173) |
   | API health | [http://localhost:4000/health](http://localhost:4000/health) |
   | API AI status (requires user JWT) | [http://localhost:4000/api/ai/health](http://localhost:4000/api/ai/health) |
   | ML service health / OpenAPI | [http://localhost:8000/health](http://localhost:8000/health) / [http://localhost:8000/docs](http://localhost:8000/docs) |
   | AI service health / OpenAPI | [http://localhost:8001/api/ai/health](http://localhost:8001/api/ai/health) / [http://localhost:8001/docs](http://localhost:8001/docs) |
   | Prometheus | [http://localhost:9090](http://localhost:9090) |
   | Grafana | [http://localhost:3000](http://localhost:3000) |

   The direct Python health endpoints are for service health checks. Business routes are protected by internal service tokens and should not be called from the browser.

## End-to-end product workflow

1. **Register and sign in** in the React app. Authenticated API calls use the access token.
2. **Create a project** with its Git repository URL from the Projects screen. A GitHub token in `GITHUB_TOKEN` may be needed for private repositories or rate-limited requests.
3. **Analyze the project** from its project details. Review analysis results before requesting infrastructure artifacts.
4. **Review deployment risk** by creating or opening a deployment. The API sends deployment features to the ML service; its probability, model version, and policy category remain authoritative. Configure `RISK_LOW_MAX` and `RISK_MEDIUM_MAX` (defaults 30 and 70). The AI explanation is separate and may be unavailable without affecting the prediction.
5. **Use RAG and Copilot** by indexing the project repository, then asking questions from the Copilot page. Indexing and LLM-backed answers require a working OpenAI key; vectors persist in ChromaDB.
6. **Review monitoring** on the Monitoring page. Current generated telemetry is marked `isMock`; configure and validate real collection before using it for operational decisions.
7. **Investigate an incident** from the Incidents page. The API gathers available health, deployment, and rollback history. Add application logs or Docker/Kubernetes status when available. The AI report contains evidence, hypotheses, uncertainty, recommendations, and verification steps; it does not run recovery actions.
8. **Run self-healing workflows** from the Healing page. Rule-based evaluation records simulated outcomes. Agentic runs collect available health and deployment evidence, produce an allowlisted action proposal, require administrator approval, and record workflow/audit state. Simulation is the supported mode; live execution fails closed because runtime adapters are not configured.
9. **Evaluate AI components** by adding labeled JSONL data under the appropriate `evaluation/datasets/{synthetic,real}` directory and running the evaluator. Review only measured aggregate results in the authenticated Evaluations page. See [evaluation/README.md](./evaluation/README.md) for schemas, provenance rules, and commands.

For route-level details, see [docs/api/overview.md](./docs/api/overview.md), [apps/api/README.md](./apps/api/README.md), [apps/ai-service/README.md](./apps/ai-service/README.md), and [apps/ml-service/README.md](./apps/ml-service/README.md).

## Run services without Compose

Install Node workspaces and create Python virtual environments:

```powershell
npm install

cd apps\ml-service
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
deactivate
cd ..\..

cd apps\ai-service
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
deactivate
cd ..\..
```

Run PostgreSQL separately and configure `.env` with its URL. Start each process in a separate terminal from the repository root:

```powershell
npm run dev:web
npm run dev:api
npm run dev:ml
npm run dev:ai
```

The API and AI service must share their respective internal tokens. For local AI development, configure `AI_SERVICE_URL=http://localhost:8001`, `AGENTIC_HEALING_EXECUTOR_URL=http://localhost:4000/api/internal/agentic-healing`, and either a local persistent Chroma directory or a reachable Chroma server. See each service README for its environment options.

## Development and validation commands

| Command | Purpose |
|---|---|
| `npm test` | API tests |
| `npm run test:ai` | AI service tests |
| `cd apps\ml-service; py -3 -m pytest -q` | ML service tests |
| `npm run lint:api` / `npm run lint:web` | TypeScript checks |
| `npm run build:api` / `npm run build:web` | API and web production builds |
| `docker compose config --quiet` | Validate Compose configuration |
| `npm run docker:down` | Stop the Compose stack |

The web workspace currently has typecheck/build scripts but no dedicated unit-test script. Full end-to-end testing requires a running database and all required services. See [docs/TESTING_STRATEGY.md](./docs/TESTING_STRATEGY.md).

## Environment variables

The full variable reference is in [.env.example](./.env.example). Important integration settings:

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `JWT_ACCESS_SECRET` | API database and authentication |
| `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS` | API-to-AI endpoint and request timeout |
| `AI_SERVICE_INTERNAL_TOKEN` | Shared API/AI token for AI and RAG business requests |
| `AGENTIC_HEALING_INTERNAL_TOKEN` | Separate shared token for agentic workflow and executor calls |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | LLM and embedding provider configuration |
| `CHROMA_HOST`, `CHROMA_PORT`, `CHROMA_PERSIST_DIR` | Remote or embedded persistent vector storage |
| `RISK_LOW_MAX`, `RISK_MEDIUM_MAX` | Configurable deployment-risk category boundaries |
| `AGENTIC_HEALING_SIMULATION_MODE`, `AGENTIC_HEALING_MAX_REPLICAS` | Recovery simulation policy and scaling ceiling |
| `GITHUB_TOKEN` | Optional server-side GitHub access |

## Repository map

```text
apps/
  web/                 React + Vite frontend
  api/                 Express + TypeScript API and Prisma schema
  ml-service/          FastAPI deployment-risk model
  ai-service/          FastAPI LLM, RAG, incident and LangGraph workflows
packages/
  shared-types/        Shared frontend/API contracts
  config/              Shared TypeScript configuration
evaluation/             Dataset contracts, evaluator scripts, aggregate results
infrastructure/
  docker/              Service Dockerfiles
  monitoring/          Prometheus and Grafana configuration
  kubernetes/           Partial Kustomize scaffold
docs/                   API, workflow, security, operations, and testing guides
```

## Documentation

- [Architecture](./ARCHITECTURE.md)
- [Documentation index](./docs/README.md)
- [API overview](./docs/api/overview.md)
- [Security and safety](./docs/security.md)
- [Monitoring](./docs/MONITORING.md)
- [Self-healing](./docs/SELF_HEALING.md)
- [Rollback behavior](./docs/AUTOMATIC_ROLLBACK.md)
- [Docker Compose](./docs/DOCKER.md)
- [Kubernetes status](./docs/KUBERNETES.md)
- [Evaluation framework](./evaluation/README.md)
