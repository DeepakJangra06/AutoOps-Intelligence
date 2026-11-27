# Docker Compose guide

The root Compose files are the supported way to start the full local platform. They run the web app, Express API, ML service, AI service, PostgreSQL, ChromaDB, Prometheus, and Grafana.

## Prerequisites

- Docker Engine/Desktop with Compose v2
- Enough memory/disk to build Node and Python images and persist databases/models
- An OpenAI API key for LLM-backed operations (optional for service startup)

## Configure and start

From the repository root:

```powershell
Copy-Item .env.example .env
```

Set two different random values in `.env`:

- `AI_SERVICE_INTERNAL_TOKEN` — shared by the API and AI service for AI/RAG requests.
- `AGENTIC_HEALING_INTERNAL_TOKEN` — shared by the API and AI service for workflow/executor calls.

You can generate values with Node.js:

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Also set `OPENAI_API_KEY` if you intend to use chat, explanations, embeddings, incident reports, or AI infrastructure generation. Keep `AGENTIC_HEALING_SIMULATION_MODE=true`. Replace development JWT/database/Grafana credentials before using any shared environment.

Validate the file and start the full stack:

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Wait for health checks. Apply database migrations before using database-backed features:

```powershell
docker compose exec api npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
```

Open the UI at `http://localhost:5173` and register an account. There is no seeded demo account.

## Services and local ports

| Service | Host URL / port | Notes |
|---|---|---|
| Web | `http://localhost:5173` | Nginx in the default Compose file |
| API | `http://localhost:4000` | Health at `/health`; API routes under `/api` |
| ML service | `http://localhost:8000` | Health `/health`; OpenAPI `/docs` |
| AI service | `http://localhost:8001` | Health `/api/ai/health`; OpenAPI `/docs` |
| PostgreSQL | `localhost:5432` | Persistent named volume |
| ChromaDB | Internal network only | Persistent named volume; no host port is published |
| Prometheus | `http://localhost:9090` | Check targets before trusting telemetry |
| Grafana | `http://localhost:3000` | Local defaults are `admin`/`admin`; change them |

Compose sets the internal service URLs for API/AI communication. The AI health endpoint can report that the vector store is degraded even when the process itself is running. An empty `OPENAI_API_KEY` does not stop container startup, but LLM-backed requests will fail with a configuration error.

## Development Compose

For source bind mounts and hot reload:

```powershell
docker compose -f docker-compose.dev.yml config --quiet
docker compose -f docker-compose.dev.yml up --build -d
```

The development file has separate `*_dev` volumes to avoid sharing local state with the default Compose stack. Stop it with:

```powershell
docker compose -f docker-compose.dev.yml down
```

## Operations

```powershell
docker compose ps
docker compose logs -f api ai-service ml-service chroma
docker compose restart ai-service
docker compose down
```

`docker compose down` preserves named volumes. `docker compose down -v` deletes database, model, vector, Prometheus, and Grafana state; only use it when data loss is intended.

## Persistent volumes

| Volume (default stack) | Stores |
|---|---|
| `autoops_pg_data` | PostgreSQL data |
| `autoops_ml_models` | ML model artifacts |
| `autoops_chroma_data` | ChromaDB vectors |
| `autoops_prometheus_data` | Prometheus time-series |
| `autoops_grafana_data` | Grafana state |

The development Compose file uses separate `*_dev` volumes.

## Important limitations

- Compose configuration can be checked without running containers; that does not verify startup or end-to-end behavior.
- Project monitoring can return mock telemetry. The bundled Prometheus scrape configuration targets a JWT-protected project metrics route without a configured bearer token; validate/fix that target before relying on it.
- Agentic recovery is simulation-only. Live action adapters are not configured.
- The Kubernetes scaffold is incomplete and does not include AI service or ChromaDB. See [KUBERNETES.md](./KUBERNETES.md).
