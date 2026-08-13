# ADR 0001: Monorepo layout

## Status

Accepted (updated for scaffold)

## Context

AutoOps spans a React UI, Node API, Python ML service, and infra-as-code.

## Decision

Single monorepo named **autoops-intelligence** with:

- `apps/web` — React frontend
- `apps/api` — Express API
- `apps/ml-service` — FastAPI ML service
- `packages/shared-types` — shared TS contracts
- `packages/config` — shared tooling config
- `infrastructure/` — Docker, Kubernetes, Terraform, monitoring
- npm workspaces for Node packages; Python venv for ML

## Consequences

- Independent run/dev for each app
- Path-filtered CI possible per app
- Clear trust boundary: API owns privileged integrations
