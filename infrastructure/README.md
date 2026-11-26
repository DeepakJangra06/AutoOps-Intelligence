# Infrastructure & Orchestration

This directory contains infrastructure, containerization, and observability configurations for AutoOps Intelligence.

| Path | Purpose | Description |
|---|---|---|
| `docker/` | Container Definitions | Production Dockerfiles (`api.Dockerfile`, `web.Dockerfile`, `ml-service.Dockerfile`, `ai-service.Dockerfile`) and `nginx.conf` |
| `monitoring/` | Observability & Metrics | Prometheus scrape configs (`prometheus/prometheus.yml`) and Grafana datasources/dashboards (`grafana/`) |
| `kubernetes/` | Cluster Manifests | Kubernetes deployment manifests and Kustomize overlays (`base/`, `overlays/local`, `overlays/staging`, `overlays/production`) |
| `terraform/` | Cloud Infrastructure | AWS IaC modules |

### Operations Guides
- [Docker Compose Guide](../docs/DOCKER.md): Local containerization and testing instructions.
- [Kubernetes Guide](../docs/KUBERNETES.md): Multi-environment Kubernetes deployment, Kustomize overlays, and scaling instructions.
