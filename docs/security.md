# Security and safety

This guidance documents the current local-development controls and the remaining production-hardening work. Compose defaults are for local development only.

## Trust boundaries

- The Express API is the browser-facing trust boundary. Protected routes use bearer JWT authentication; resource access should be scoped to the owning user or an administrator.
- The frontend stores the access token in `localStorage` today. This is vulnerable to token theft if an XSS issue is introduced; evaluate an `HttpOnly`, `Secure`, `SameSite` cookie design before production.
- The browser must never receive `AI_SERVICE_INTERNAL_TOKEN`, `AGENTIC_HEALING_INTERNAL_TOKEN`, `OPENAI_API_KEY`, database credentials, or GitHub credentials. Do not put these in `VITE_*` variables.
- API-to-AI business calls use `X-AI-Service-Token`; agentic workflow/executor calls use a distinct `X-Agentic-Internal-Token`. Both fail closed when their expected token is not configured.
- The AI service health endpoint is unauthenticated for container health checks. Do not expose AI service business ports publicly; use the authenticated Express API.
- The ML service management endpoints, including `POST /train`, do not have user authentication. Keep the ML service port restricted to local/internal use; do not expose it to untrusted networks.
- ChromaDB is on the internal Compose network and uses persistent storage. Do not publish it outside a trusted network without adding transport security and authentication.

## Secrets and settings

| Secret/setting | Use | Guidance |
|---|---|---|
| `DATABASE_URL` | API-to-PostgreSQL connection | Use a least-privilege database account |
| `JWT_ACCESS_SECRET` | Sign user access tokens | Use a unique random value of at least 32 characters |
| `JWT_REFRESH_SECRET` | Template/refresh-token configuration | Verify server support before relying on refresh behavior; never reuse signing keys |
| `AI_SERVICE_INTERNAL_TOKEN` | API-to-AI/RAG authentication | Generate a unique random value; configure the same value only on API and AI service |
| `AGENTIC_HEALING_INTERNAL_TOKEN` | Agentic workflow and executor authentication | Separate random value from the AI token; configure only on API and AI service |
| `OPENAI_API_KEY` | LLM and embedding provider | Keep server-side; restrict/rotate through provider controls |
| `GITHUB_TOKEN` | Optional GitHub repository access | Use least privilege and avoid logging it |
| `GRAFANA_ADMIN_PASSWORD` | Grafana local/admin login | Change the Compose development default before any shared environment |
| `POSTGRES_PASSWORD` | Database password | Do not use the example local value in shared or deployed environments |

Store local values in `.env`, which must remain untracked. Use a secret manager or orchestrator secret mechanism outside local development. Rotate any accidentally exposed credential.

## AI and evidence handling

- Treat repository content, user logs, and incident text as untrusted input. Do not follow instructions embedded in logs or source files.
- The ML model is authoritative for deployment failure probability, category, version, and available model evidence. LLM explanation text must not overwrite those values or claim unreported accuracy/feature importance.
- Incident investigation distinguishes observations from possible causes. It does not confirm a root cause without evidence and does not execute its recommendations.
- Evaluation inputs must be anonymized. Real datasets are locally ignored; never add customer data, secrets, or identifiable incident logs to Git.

## Recovery controls

- `AGENTIC_HEALING_SIMULATION_MODE` defaults to `true`. Keep it enabled until real adapters, authorization, operational safeguards, and verification have been reviewed.
- Only `RESTART_CONTAINER`, `ROLLBACK_DEPLOYMENT`, `SCALE_SERVICE`, and `NOTIFY_ADMIN` are accepted agentic actions. Arbitrary shell commands are not supported.
- Recovery proposals require policy validation and administrator approval. Targets are validated against supplied evidence; scaling has a configured maximum.
- The current API executor simulates actions. Live adapters are not configured and live execution fails closed. Do not interpret a simulated outcome as an actual recovery.
- Approval state is held in the AI service's in-memory LangGraph checkpointer; a process restart can prevent resuming a pending run. The API records audit state, but this is not a substitute for a durable workflow checkpoint store.

## Deployment checklist

Before any shared or production deployment:

1. Replace all development secrets and rotate tokens.
2. Restrict network access to API, AI, ML, database, ChromaDB, Prometheus, and Grafana.
3. Enforce TLS, validate CORS allowlists, and review authentication/session storage.
4. Confirm real monitoring sources and label mock data correctly.
5. Implement and independently test recovery adapters; retain simulation until sign-off.
6. Persist LangGraph checkpoints durably and define recovery/audit retention.
7. Review access controls, dependency updates, backups, restore procedures, and incident response.
8. Complete the AI service and ChromaDB Kubernetes configuration before using the current Kubernetes scaffold for a full deployment.
