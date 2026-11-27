# Kubernetes manifest status

The repository contains a partial Kustomize scaffold under `infrastructure/kubernetes/`. It is not a complete deployment definition for the current AutoOps application and must not be treated as production-ready.

## What is currently represented

The base manifests include resources for:

- Namespace and application ConfigMap/Secret template
- PostgreSQL
- Express API
- ML service and model-artifact PVC
- Web frontend
- Ingress and HPA

The `local`, `staging`, and `production` overlays patch selected configuration, replicas, resources, affinity, ingress, and disruption-budget resources.

## Gaps to close before applying

The current Kubernetes base does **not** deploy the AI service or ChromaDB, and therefore does not provide the current RAG/LLM runtime topology. It also lacks a complete Prometheus/Grafana deployment. The ConfigMap and secret template do not yet define all current AI integration settings, including:

- `AI_SERVICE_URL` and `AI_SERVICE_INTERNAL_TOKEN`
- `AGENTIC_HEALING_INTERNAL_TOKEN`, `AGENTIC_HEALING_EXECUTOR_URL`, and recovery safety settings
- `OPENAI_API_KEY`
- Chroma host, port, and persistent storage configuration
- Current risk thresholds and any required monitoring authentication

The checked-in Secret manifest contains placeholder values. Never apply it unchanged. The production overlay uses example domains and has not been validated as a complete working deployment. Database migrations, image publishing, TLS/certificates, backup/restore, secret rotation, and real monitoring/recovery adapters also require an environment-specific plan.

## Safe review only

You may inspect/render the manifests without applying them:

```powershell
kubectl kustomize infrastructure/kubernetes/overlays/local
kubectl kustomize infrastructure/kubernetes/overlays/staging
kubectl kustomize infrastructure/kubernetes/overlays/production
```

Rendering is not a schema, security, or runtime validation. Do not run `kubectl apply` against a shared or production cluster until the gaps above are addressed, images and secrets are configured, and the complete deployment has been reviewed and tested.

For the currently supported local full-stack environment, use [Docker Compose](./DOCKER.md).
