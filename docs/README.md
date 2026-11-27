# Documentation index

## Getting started and workflows

| Document | Purpose |
|---|---|
| [../README.md](../README.md) | Full local setup, end-to-end product workflow, service links and commands |
| [../ARCHITECTURE.md](../ARCHITECTURE.md) | Current service topology, request flows, trust boundaries and limitations |
| [DOCKER.md](./DOCKER.md) | Full-stack Docker Compose startup, migrations, operations and volumes |
| [KUBERNETES.md](./KUBERNETES.md) | Scope and limitations of the current Kustomize scaffold |

## API and operations

| Document | Purpose |
|---|---|
| [api/overview.md](./api/overview.md) | Current API route groups and authentication |
| [MONITORING.md](./MONITORING.md) | Health scoring, mock telemetry and Prometheus-compatible output |
| [SELF_HEALING.md](./SELF_HEALING.md) | Rule-based and LangGraph recovery workflows, safeguards and known limits |
| [AUTOMATIC_ROLLBACK.md](./AUTOMATIC_ROLLBACK.md) | Current rollback simulation, loop guard and API routes |
| [security.md](./security.md) | Secrets, authentication, service tokens and recovery safety |
| [TESTING_STRATEGY.md](./TESTING_STRATEGY.md) | Available test commands and boundaries of local validation |

## Feature guides

| Document | Purpose |
|---|---|
| [../apps/api/README.md](../apps/api/README.md) | Express API setup and API details |
| [../apps/web/README.md](../apps/web/README.md) | Frontend routes and development |
| [../apps/ml-service/README.md](../apps/ml-service/README.md) | Risk prediction, model metadata and training |
| [../apps/ai-service/README.md](../apps/ai-service/README.md) | AI, RAG, incident and agentic-healing endpoints |
| [../evaluation/README.md](../evaluation/README.md) | Dataset contracts, provenance, metrics and evaluator usage |

## Architecture decisions and historical plans

| Document | Purpose |
|---|---|
| [adr/0001-monorepo-layout.md](./adr/0001-monorepo-layout.md) | Monorepo decision record |
| [phases/](./phases/) | Phase planning records; these describe planned delivery and are not an authoritative inventory of runtime capability |

Check the feature guides and current source routes when a phase document differs from the running implementation.
