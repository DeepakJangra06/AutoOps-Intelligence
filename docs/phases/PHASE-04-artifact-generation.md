# Phase 04 — Artifact Generation

**Status:** Planned  
**Goal:** Generate Dockerfile, Kubernetes manifests, and GitHub Actions workflows from analysis results.

## Planned files

- `modules/generators` (+ templates per stack family)
- `GeneratedArtifact` persistence
- Web: `features/artifacts`

## Rules

- Templates versioned; output reviewable before apply
- No silent push to user repos unless explicitly requested later
