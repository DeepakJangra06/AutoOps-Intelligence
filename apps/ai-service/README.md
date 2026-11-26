# AutoOps AI Service

Dedicated Python FastAPI microservice for AutoOps Intelligence LLM capabilities:

- DevOps Copilot chat
- Repository analysis
- Infrastructure generation guidance
- Deployment risk explanation
- Incident investigation

Deployment risk explanation is integrated with the ML prediction flow. Copilot/RAG/LangGraph functionality continues to evolve independently.

## Stack

- Python 3.12+
- FastAPI + Uvicorn
- LangChain + LangChain-OpenAI
- Pydantic Settings + python-dotenv
- OpenAI as the initial LLM provider

## Layout

```
apps/ai-service/
├── app/
│   ├── main.py
│   ├── core/          # config, logging, exceptions
│   ├── routes/        # /api/ai/*
│   ├── schemas/       # Pydantic request/response models
│   ├── services/      # LLM + foundation handlers
│   └── agents/        # agent scaffolds (LangGraph later)
├── tests/
├── requirements.txt
├── Dockerfile
├── .env.example
└── README.md
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/ai/health` | Service health + OpenAI config status |
| `POST` | `/api/ai/chat` | **AI DevOps Copilot** — LangChain conversational service with strict project context grounding (`answer`, `relevant_files`, `suggested_actions`, `warnings`) |
| `POST` | `/api/ai/analyze-repository` | Repository analysis foundation |
| `POST` | `/api/ai/generate-infrastructure` | **AI Infrastructure Generator** — generates validated Dockerfile, `docker-compose.yml`, Kubernetes manifests (`Deployment`, `Service`, `ConfigMap`, `Secret` template), and GitHub Actions CI/CD workflow from verified repository metadata |
| `POST` | `/api/ai/explain-risk` | Explain an authoritative ML risk prediction with separated observed evidence, LLM hypotheses, tests, and rollout precautions |
| `POST` | `/api/ai/investigate-incident` | Incident investigation foundation |
| `POST` | `/api/rag/index` | **RAG Indexing** — filter, chunk, embed, and store repository files in ChromaDB (supports `forceReindex`) |
| `POST` | `/api/rag/retrieve` | **RAG Retrieval** — semantic similarity search scoped to a single `projectId` |
| `DELETE` | `/api/rag/index` | Delete all vectors for a project |
| `GET` | `/api/rag/status/{project_id}` | Inspect vector index chunk count and indexed files (no LLM/embedding call) |

Also exposed: `GET /health` (alias for Compose healthchecks) and OpenAPI at `/docs`.

LLM-backed routes return **HTTP 503 `CONFIGURATION_ERROR`** when `OPENAI_API_KEY` is missing. No fake AI answers are returned.

## Local setup

```bash
# From repo root
cp apps/ai-service/.env.example apps/ai-service/.env
# Edit apps/ai-service/.env and set OPENAI_API_KEY=sk-...

cd apps/ai-service
py -3 -m venv .venv
# Windows
.venv\Scripts\activate
# macOS/Linux
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
```

Or from the monorepo root:

```bash
npm run dev:ai
```

- Health: http://localhost:8001/api/ai/health
- Swagger: http://localhost:8001/docs

## Example requests

```bash
curl http://localhost:8001/api/ai/health

curl -X POST http://localhost:8001/api/ai/chat \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"How should I roll back a failed deployment?\"}"
```

## Tests

```bash
cd apps/ai-service
pip install -r requirements.txt
pytest -q
```

Tests use a fake LLM stub for success paths and assert clear configuration errors when the API key is absent. They never call the real OpenAI API.

## Docker

```bash
# From repo root
docker compose up -d --build ai-service
```

Compose image build context uses `infrastructure/docker/ai-service.Dockerfile`.

## Integration notes

- Default port **8001** (ml-service remains on **8000**).
- Root `.env.example` includes `AI_SERVICE_URL=http://localhost:8001`.
- The Express API passes the saved ML output and feature snapshot to `/api/ai/explain-risk` when risk details are requested.
- ML failure probability, risk category, model version, and policy decision remain authoritative; LLM output is limited to narrative and recommendations.
- If the AI service is unavailable, the API still returns the prediction and reports why the explanation is unavailable.
- Existing ML prediction and training remain the source of truth; the LLM does not recalculate scores or feature importance.

## Environment variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `OPENAI_API_KEY` | _(empty)_ | Required for LLM endpoints |
| `OPENAI_MODEL` | `gpt-4o-mini` | Chat model |
| `OPENAI_TEMPERATURE` | `0.2` | Sampling temperature |
| `OPENAI_MAX_TOKENS` | `2048` | Max completion tokens |
| `OPENAI_TIMEOUT_SECONDS` | `60` | Provider timeout |
| `AI_SERVICE_PORT` | `8001` | Listen port |
| `LOG_LEVEL` | `INFO` | Logging level |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:4000` | Allowed origins |
