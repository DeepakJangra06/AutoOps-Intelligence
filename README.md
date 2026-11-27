# AutoOps Intelligence

**AI-Powered Predictive and Self-Healing DevOps Automation Platform**

Monorepo with independently runnable React, API, ML, and AI services, including deployment-risk prediction, incident investigation, and simulation-first agentic self-healing.

The authenticated **AI Evaluations** dashboard presents measured RAG, ML risk, incident, self-healing, and infrastructure-generation results. Evaluation datasets, provenance rules, metric definitions, and run commands are documented in [evaluation/README.md](./evaluation/README.md). No benchmark results are bundled or fabricated.

## Structure

```
autoops-intelligence/
├── apps/
│   ├── web/          # React + Vite + Tailwind
│   ├── api/          # Node.js + Express + TypeScript
│   ├── ml-service/   # Python + FastAPI (risk ML)
│   └── ai-service/   # Python + FastAPI + LangChain/LangGraph
├── packages/
│   ├── shared-types/ # Shared TypeScript types
│   └── config/       # Shared TS base config
├── infrastructure/   # Docker, Kubernetes, Terraform, monitoring
├── .github/workflows/
├── docs/
├── docker-compose.yml
├── .env.example
├── package.json
└── README.md
```

Full design: [ARCHITECTURE.md](./ARCHITECTURE.md)

## Prerequisites

- Node.js 20+
- npm 10+
- Python 3.11+ (Windows: `py -3` launcher)
- Docker Desktop (optional, for Compose)

## Setup

```bash
# From repo root
cp .env.example .env

# Node workspaces (web + api + packages)
npm install

# ML service virtualenv
cd apps/ml-service
py -3 -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cd ../..

# AI service virtualenv
cd apps/ai-service
py -3 -m venv .venv
# Windows:
.venv\Scripts\activate
pip install -r requirements.txt
cd ../..
```

Set the same randomly generated `AI_SERVICE_INTERNAL_TOKEN` in the root/API and AI-service environments to authenticate API-to-AI and RAG requests. Also set the same `AGENTIC_HEALING_INTERNAL_TOKEN` in the API and AI-service environments for the agentic workflow. Use at least 32 random characters for each token. Recovery simulation defaults to enabled; live recovery remains blocked until concrete runtime adapters are configured.

Set `OPENAI_API_KEY` to enable LLM-backed workflows. RAG uses `CHROMA_HOST` and `CHROMA_PORT` when configured; without a host, the AI service uses embedded persistent ChromaDB at `CHROMA_PERSIST_DIR`.

## Run each service independently

### Frontend (`apps/web`)

```bash
npm run dev:web
```

- URL: http://localhost:5173

### API (`apps/api`)

```bash
npm run dev:api
```

- Health: http://localhost:4000/health
- Also: http://localhost:4000/api/v1/health

### ML service (`apps/ml-service`)

```bash
# Option A — from repo root (Windows uses py launcher)
npm run dev:ml

# Option B — from apps/ml-service with venv active
.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Health: http://localhost:8000/health

### AI service (`apps/ai-service`)

```bash
# Option A — from repo root (Windows uses py launcher)
npm run dev:ai

# Option B — from apps/ai-service with venv active
.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
```

- Health: http://localhost:8001/api/ai/health
- Swagger: http://localhost:8001/docs
- Guide: [apps/ai-service/README.md](./apps/ai-service/README.md)

### Evaluations

Follow [evaluation/README.md](./evaluation/README.md) to add a labeled JSONL dataset and run component-specific evaluators. Result JSON is written under `evaluation/results/`; the API exposes only validated aggregate metrics to the authenticated dashboard at `/evaluations`. The same results directory is mounted into the API in both Compose configurations.

### Docker Compose (all services)

```bash
# Create .env from .env.example and set the shared internal tokens and OPENAI_API_KEY.
docker compose up --build
```

Compose starts a separate ChromaDB service with a named persistent volume (`autoops_chroma_data`). The API waits for PostgreSQL, ML, and AI health checks; the AI service waits for ChromaDB. The AI and RAG service endpoints require `X-AI-Service-Token`; health probes remain unauthenticated for container orchestration. The authenticated API exposes `GET /api/ai/health` and the Copilot page polls it every 30 seconds.

## AI API integration

The React app calls the authenticated Express API; it does not call the Python service directly. The API forwards requests to `AI_SERVICE_URL` with `X-AI-Service-Token`, a configurable `AI_SERVICE_TIMEOUT_MS`, and normalized service errors. Protected AI routes include `/api/ai/chat`, `/api/ai/health`, `/api/rag/*`, `/api/incidents/investigate`, deployment-risk explanation, infrastructure generation, and agentic-healing workflows. Python OpenAPI documentation is available at `http://localhost:8001/docs`.

## Command reference

| Command | What it does |
|---|---|
| `npm install` | Install Node workspace deps |
| `npm run dev:web` | Start Vite frontend |
| `npm run dev:api` | Start Express API (tsx watch) |
| `npm run dev:ml` | Start FastAPI ML service |
| `npm run dev:ai` | Start FastAPI AI service |
| `npm run test:ai` | Run AI service pytest suite |
| `npm run build:web` | Build frontend |
| `npm run build:api` | Compile API TypeScript |
| `npm run lint:web` | Typecheck frontend |
| `npm run lint:api` | Typecheck API |
| `npm run docker:up` | `docker compose up -d` |
| `npm run docker:down` | `docker compose down` |
| `pip install -r apps/ml-service/requirements.txt` | Install Python deps (in venv) |

## Documentation

- [Architecture](./ARCHITECTURE.md)
- [Docs index](./docs/README.md)
- [Security](./docs/security.md)
