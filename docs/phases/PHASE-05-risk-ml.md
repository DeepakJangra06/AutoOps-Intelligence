# Phase 05 — Risk ML

**Status:** Planned  
**Goal:** FastAPI ml-service with scikit-learn model; API risk module as client.

## Planned files

- Full `apps/ml-service` inference/training
- `modules/risk` in `apps/api`
- Feature mapping from Analysis → ML payload
- Web: `features/risk`

## Rules

- Real model training path (even if initial dataset is synthetic but labeled and documented)
- No hardcoded fake scores in production code paths
