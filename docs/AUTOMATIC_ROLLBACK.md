# Deployment rollback workflow

## Current behavior

Rollback is a guarded, **simulation-only** workflow in the current implementation. Calling the rollback API records the proposed rollback and audit details; it does not issue Kubernetes commands or mutate a live cluster. Post-rollback health in the current engine is a fixed simulated sample, not a measurement from a running service.

The route is request-driven; this documentation does not imply a background monitor automatically invokes rollback. The API selects the latest successful deployment marked stable, falling back to the latest successful deployment. If the database lookup fails, the current code has an in-memory/fallback behavior; treat that result as development behavior, not verified production state.

## Loop guard

The engine blocks a rollback when it counts at least three successful rollback events for the project in the preceding 30 minutes. A blocked event is recorded as `LOOP_BLOCKED` and indicates manual intervention. History uses database records when available and process-memory fallback otherwise.

## Routes

These routes require an authenticated user; privileged state-changing routes require ADMIN or DEVELOPER:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/deployments/:id/auto-rollback` | Request simulated rollback; body may include a `trigger` and `reason` |
| `GET` | `/api/projects/:id/rollbacks` | Read rollback history |
| `POST` | `/api/deployments/:id/mark-stable` | Mark deployment metadata as stable |

`mark-stable` currently updates the stable flag; it does not itself enforce the five-minute telemetry probation described in older design notes. Operators must not interpret the flag as independently verified health.

## Audit and safety

Rollback records include trigger, target, status, result summary, and audit entries. The engine is initialized in safe-simulation mode and does not execute `kubectl` or other shell commands. A simulated `SUCCESS` means the simulated workflow completed, not that a real deployment was rolled back.

Do not disable simulation or use this workflow for production recovery until real deployment adapters, authorization and target validation, reliable health verification, durable audit behavior, and operational review are implemented.
