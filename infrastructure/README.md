# Infrastructure

This directory contains container build files, local monitoring configuration, and a partial Kubernetes scaffold for AutoOps Intelligence.

| Path | Contents | Current status |
|---|---|---|
| `docker/` | Dockerfiles for web, API, ML, and AI services; Nginx configuration | Used by the root Compose files |
| `monitoring/` | Prometheus scrape configuration and Grafana dashboards/data sources | Local stack configuration; validate scrape targets and authentication |
| `kubernetes/` | Base manifests and local/staging/production Kustomize overlays | Partial scaffold; AI service, ChromaDB, and complete monitoring are not deployed here |

Use [the Docker Compose guide](../docs/DOCKER.md) for the currently supported full local stack. The [Kubernetes status guide](../docs/KUBERNETES.md) lists gaps that must be resolved before applying those manifests to a cluster.
