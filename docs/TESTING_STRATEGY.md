# Testing and validation

This guide describes the test tooling that exists in the repository. It does not assert coverage targets, latency SLAs, or model-quality results unless they have been measured by a run and recorded.

## Test commands

Run commands from the repository root unless noted:

| Scope | Command | What it validates |
|---|---|---|
| API | `npm test` | Node test-runner suites under `apps/api` |
| AI service | `npm run test:ai` | FastAPI/service tests using stubbed LLM behavior |
| ML service | `cd apps/ml-service; py -3 -m pytest -q` | Model prediction, feature, and service tests |
| API typecheck | `npm run lint:api` | TypeScript diagnostics |
| Web typecheck | `npm run lint:web` | Frontend TypeScript diagnostics |
| API build | `npm run build:api` | API TypeScript build |
| Web build | `npm run build:web` | Frontend typecheck and Vite production build |
| Compose syntax | `docker compose config --quiet` and `docker compose -f docker-compose.dev.yml config --quiet` | Compose configuration parsing only |

The web workspace has no dedicated unit-test script at present. Browser validation requires a running frontend/API stack; a successful production build does not prove browser workflows.

## Important workflows to verify

1. Register/login; reject missing/invalid JWTs on protected routes.
2. Create and analyze an authorized project.
3. Create a deployment; verify the ML score, configured policy band, model metadata, and independent LLM explanation.
4. Index/retrieve project RAG content and verify ownership checks and service-token protection.
5. Investigate an incident with measured evidence and with missing/mock evidence; verify uncertainty, source warnings, and no executed recovery.
6. Run agentic recovery through proposal, policy, administrator approval/denial, simulation, verification, and audit reporting. Unsafe or unsupported live actions must fail closed.
7. Load evaluation results from actual runner outputs; missing measurements should remain “not measured,” not zero.
8. Verify existing login, projects, deployments, and frontend navigation remain functional.

## Full-stack validation

For integration and browser-level checks:

1. Confirm `docker info` succeeds; Docker CLI availability alone is not enough.
2. Configure `.env` and start the stack using [DOCKER.md](./DOCKER.md).
3. Apply Prisma migrations before testing database-backed flows.
4. Wait for every health check, then run authenticated journeys through the browser and verify API responses and persisted records.
5. Record exact commands, exit codes, test counts, service health, and any unverified boundaries.

If Docker is unavailable, isolated service tests and build checks can still run, but database-backed integration and full-stack E2E are unverified. Report that limitation explicitly rather than treating Compose configuration validation as a runtime test.

## Evaluation is separate from tests

The evaluation framework measures captured component outputs against labeled records. It is not a substitute for unit, integration, or browser tests. Use held-out datasets and follow the synthetic/real provenance rules in [evaluation/README.md](../evaluation/README.md). Do not publish model-quality claims from synthetic training metadata or from unexecuted evaluator runs.

## Known environment boundaries

- Monitoring can fall back to `isMock: true` telemetry; it must not be used as evidence of production behavior.
- LLM tests use stubs and do not prove external provider availability.
- Agentic recovery is simulation-only until live adapters are implemented and reviewed.
- The Kubernetes manifests are incomplete for the integrated AI/Chroma stack.
