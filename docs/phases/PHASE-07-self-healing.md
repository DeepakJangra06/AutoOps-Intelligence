# Phase 07 — Self-Healing

**Status:** Planned  
**Goal:** Policy-driven rollback, restart, and scaling with audit trail.

## Planned files

- `modules/healing`
- Integrations for K8s/Docker actions
- `HealingAction` records
- Web: `features/healing`

## Safety

- Explicit policies, dry-run mode, and human override hooks before aggressive automation
