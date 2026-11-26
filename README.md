# AutoOps Intelligence

**AI-Powered Predictive and Self-Healing DevOps Automation Platform**

Monorepo with independently runnable React, API, ML, and AI services, including deployment-risk prediction, incident investigation, and simulation-first agentic self-healing.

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

For agentic recovery, set the same generated `AGENTIC_HEALING_INTERNAL_TOKEN` in the root/API and AI-service environments. Recovery simulation defaults to enabled. Live recovery is blocked until concrete runtime adapters are configured.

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

### Docker Compose (all services)

```bash
docker compose up --build
```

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
