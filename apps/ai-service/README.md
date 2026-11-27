# AutoOps AI service (`apps/ai-service`)

FastAPI service for LLM-backed Copilot, risk explanations, infrastructure generation, incident reports, RAG, and the controlled LangGraph recovery workflow.

## Service boundary and safety

The React app calls the Express API, not this service directly. AI and RAG business endpoints require `X-AI-Service-Token`; configure the same `AI_SERVICE_INTERNAL_TOKEN` in the API and AI service. Agentic workflow endpoints use `X-Agentic-Internal-Token` and the separate shared `AGENTIC_HEALING_INTERNAL_TOKEN`. Health checks are unauthenticated for orchestration.

`OPENAI_API_KEY` is required for LLM and embedding operations. Without it, those requests return a configuration error; the service does not substitute fake LLM answers. The ML prediction is authoritative: `/api/ai/explain-risk` adds narrative and recommendations without changing the model score, risk band, model version, or feature evidence.

Incident investigation analyzes supplied structured evidence. The Express API gathers available health, deployment, rollback, and pipeline-log data; application logs and Docker/Kubernetes status may be operator-provided. Current monitoring can be mock telemetry and the report carries source-availability warnings. Root causes remain hypotheses; this endpoint does not execute recommendations.

LangGraph recovery is simulation-first and all recovery actions require administrator approval. Actions are limited to container restart, rollback to a verified stable deployment, bounded scaling, and administrator notification. There are no live execution adapters in this repository; disabling simulation fails closed. Approval checkpoints live in process memory, so a service restart can prevent resuming a pending workflow. The API persists workflow/audit records.

## Endpoints

| Method | Path | Authentication | Description |
|---|---|---|---|
| `GET` | `/api/ai/health` | None (health only) | Service, LLM configuration, and vector-store status |
| `POST` | `/api/ai/chat` | `X-AI-Service-Token` | Copilot response; can include project RAG context |
| `POST` | `/api/ai/analyze-repository` | `X-AI-Service-Token` | Repository-analysis endpoint |
| `POST` | `/api/ai/generate-infrastructure` | `X-AI-Service-Token` | AI infrastructure generation |
| `POST` | `/api/ai/explain-risk` | `X-AI-Service-Token` | Explain an existing ML result |
| `POST` | `/api/ai/investigate-incident` | `X-AI-Service-Token` | Evidence-grounded report; recommendation only |
| `POST` | `/api/rag/index` | `X-AI-Service-Token` | Index or re-index repository data |
| `POST` | `/api/rag/retrieve` | `X-AI-Service-Token` | Retrieve project-scoped chunks |
| `GET` | `/api/rag/status/{project_id}` | `X-AI-Service-Token` | Read vector index status |
| `DELETE` | `/api/rag/index` | `X-AI-Service-Token` | Delete a project's vector data |
| `POST` | `/api/agentic-healing/runs` | `X-Agentic-Internal-Token` | Start a LangGraph workflow |
| `POST` | `/api/agentic-healing/runs/{run_id}/approval` | `X-Agentic-Internal-Token` | Resume a workflow with an approval decision |
| `GET` | `/health` | None | Health-check alias |
| `GET` | `/docs` | None | OpenAPI documentation |

The Express API also exposes user-authenticated routes; see [the API overview](../../docs/api/overview.md).

## Local setup

From the repository root, copy `apps/ai-service/.env.example` to `apps/ai-service/.env`, set `OPENAI_API_KEY`, and configure both shared internal tokens to match the root/API environment:

```powershell
cd apps\ai-service
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
```

Or, after dependencies and environment are configured, run `npm run dev:ai` from the repository root. Health is at `http://localhost:8001/api/ai/health`; OpenAPI is at `http://localhost:8001/docs`.

For remote ChromaDB set `CHROMA_HOST` and `CHROMA_PORT`. When `CHROMA_HOST` is empty, the service uses persistent embedded ChromaDB at `CHROMA_PERSIST_DIR`. Compose configures a separate Chroma service and named data volume.

## Tests

From the repository root:

```powershell
npm run test:ai
```

Or from this directory, activate the virtual environment and run `python -m pytest -q`. Tests stub the LLM and do not call the external provider.

## Important configuration

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | Empty | Provider key for LLM and embedding requests |
| `OPENAI_MODEL` | `gpt-4o-mini` | Chat model |
| `OPENAI_TEMPERATURE` | `0.2` | Sampling temperature |
| `OPENAI_MAX_TOKENS` | `2048` | Completion limit |
| `OPENAI_TIMEOUT_SECONDS` | `60` | Provider timeout |
| `AI_SERVICE_INTERNAL_TOKEN` | Empty | Shared API/AI token for AI and RAG endpoints |
| `AGENTIC_HEALING_INTERNAL_TOKEN` | Empty | Shared API/AI token for workflow calls |
| `AGENTIC_HEALING_EXECUTOR_URL` | `http://localhost:4000/api/internal/agentic-healing` | API execution and verification callback |
| `AGENTIC_HEALING_MAX_REPLICAS` | `10` | Maximum replica count in an allowed scale proposal |
| `CHROMA_HOST` | Empty | Remote Chroma hostname; empty selects embedded mode |
| `CHROMA_PORT` | `8000` | Remote Chroma port |
| `CHROMA_PERSIST_DIR` | `./data/chroma` | Embedded vector-store persistence directory |
| `RAG_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model |
| `RAG_TOP_K` | `5` | Default retrieval result count |
| `RAG_CHUNK_SIZE` | `600` | Approximate chunk size |
| `RAG_CHUNK_OVERLAP` | `80` | Approximate chunk overlap |

## Docker Compose

From the repository root, configure `.env` and run `docker compose up --build -d`. Compose starts the AI service after ChromaDB is healthy. To stop the stack use `docker compose down`; the named Chroma volume remains unless explicitly removed.
