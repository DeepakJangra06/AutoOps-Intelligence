# API overview

Public API is served by `apps/api` at `/api/v1`.  
ML service (`apps/ml-service`) is internal-only.

## Public (backend)

| Group | Status | Notes |
|---|---|---|
| Auth | Phase 02 | register, login, refresh |
| Projects | Phase 02 | CRUD linked repos |
| GitHub sync | Phase 03 | server-side Octokit |
| Analysis | Phase 03 | stack / structure / deps |
| Artifacts | Phase 04 | generate & fetch |
| Risk | Phase 05 | assess via ml-service |
| Deployments | Phase 06+ | lifecycle |
| Monitoring | Phase 06 | health & metrics |
| Healing | Phase 07 | actions + history |
| System | Phase 01 | `/health`, later `/metrics` |

Detailed OpenAPI will be added when routes are implemented.

## Internal (ml-service)

| Endpoint | Status |
|---|---|
| `GET /health` | Phase 05 |
| `POST /v1/risk/predict` | Phase 05 |
| `GET /v1/model/info` | Phase 05 |
