# Phase 03 — GitHub Analysis

**Status:** Planned  
**Goal:** Fetch repository metadata/tree; detect stack; summarize structure and dependencies.

## Planned files

- `modules/github`, `modules/analysis`
- `integrations/github.client.ts`
- Analysis persistence on `Analysis` entity
- Web: `features/analysis`

## Security

- Validate repo URLs (github.com only)
- Token server-side only
