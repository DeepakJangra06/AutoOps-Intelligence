# Backend API (`apps/api`)

Express + TypeScript + Prisma API. It is the browser-facing trust boundary for user authentication, project access, deployment workflows, and calls to the ML/AI services.

## Local setup

The API requires PostgreSQL. From the repository root, copy `.env.example` to `.env`, configure `DATABASE_URL` and a `JWT_ACCESS_SECRET` of at least 32 characters, then start PostgreSQL (for example with `docker compose up -d postgres`).

```powershell
npm install
npm run prisma:generate -w @autoops/api
npm run prisma:migrate -w @autoops/api -- --name init
npm run dev:api
```

For the full application use the root [README](../../README.md) and [Compose guide](../../docs/DOCKER.md). If running only the API, configure `ML_SERVICE_URL`, `AI_SERVICE_URL`, and service tokens as appropriate. AI-backed routes return clear errors if the AI service or its provider configuration is unavailable.

API health: `GET http://localhost:4000/health`. Application routes are mounted at `/api`.

## Main user-facing routes

All routes below require a bearer access token unless marked public. ADMIN/DEVELOPER role requirements apply to privileged writes.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Public, rate-limited registration |
| `POST` | `/api/auth/login` | Public, rate-limited login |
| `GET` | `/api/auth/me` | Current user |
| `GET`, `POST` | `/api/projects` | List or create a project |
| `POST` | `/api/projects/:id/analyze` | Analyze the project repository |
| `GET` | `/api/deployments` | List deployments |
| `POST` | `/api/deployments` | Create a deployment and evaluate risk |
| `GET` | `/api/deployments/:id/risk` | ML prediction, policy outcome, evidence and LLM explanation |
| `POST` | `/api/deployments/:id/approve` | Approve a deployment |
| `POST` | `/api/deployments/:id/rollback` | Request a rollback |
| `POST` | `/api/incidents/investigate` | Investigate with available project/deployment evidence and supplied logs |
| `POST` | `/api/projects/:id/infrastructure/generate-ai` | Generate AI-assisted infrastructure |
| `POST`, `GET` | `/api/projects/:id/healing/agentic-runs` | Start or list controlled recovery runs |
| `POST` | `/api/projects/:id/healing/agentic-runs/:runId/approval` | ADMIN approval decision |
| `GET` | `/api/evaluations/runs` | Read measured aggregate evaluation results |
| `GET` | `/api/ai/health` | Authenticated proxy for AI/LLM/vector-store status |

Additional monitoring, RAG, rule-based healing, rollback, and infrastructure history routes are listed in [the API overview](../../docs/api/overview.md).

## Deployment risk contract

The API forwards deployment features to the existing ML service and returns its probability, category, action, model version, and available feature information. `RISK_LOW_MAX` and `RISK_MEDIUM_MAX` configure policy boundaries (defaults `30` and `70`). An AI-service explanation is additional narrative; it cannot change the prediction. If explanation generation fails, the ML result remains available and an explanation error is reported.

## AI service integration

Set the same randomly generated `AI_SERVICE_INTERNAL_TOKEN` in the API and AI service. Configure `AI_SERVICE_URL` and `AI_SERVICE_TIMEOUT_MS` (default 60000 ms). Set the same `AGENTIC_HEALING_INTERNAL_TOKEN` in both services for agentic recovery callbacks. Neither token belongs in frontend environment variables.

RAG indexing/status operations verify that the authenticated user owns the project or has the ADMIN role. The API forwards AI/RAG requests to the Python service; the frontend never calls its protected business routes directly.

## Recovery safety

Rule-based healing records safe-simulation results. LangGraph runs are allowlisted, policy-validated, approval-gated, and audited. `AGENTIC_HEALING_SIMULATION_MODE` defaults to `true`. Live restart/rollback/scale/notification adapters are not configured; live attempts fail closed.

## Scripts

| Command | Description |
|---|---|
| `npm run dev:api` | Start API in watch mode from the repository root |
| `npm run build:api` | TypeScript production build |
| `npm run lint:api` | TypeScript typecheck |
| `npm test` | Run API tests |
| `npm run prisma:generate -w @autoops/api` | Generate Prisma client |
| `npm run prisma:migrate -w @autoops/api` | Create/apply development migrations |
| `npm run prisma:migrate:deploy -w @autoops/api` | Apply committed migrations |
| `npm run prisma:studio -w @autoops/api` | Open Prisma Studio |
