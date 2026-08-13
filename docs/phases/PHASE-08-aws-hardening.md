# Phase 08 — AWS Hardening

**Status:** Planned  
**Goal:** Production AWS deployment with Terraform, secrets management, and OIDC-based CI.

## Planned files

- `infrastructure/terraform/environments/*`
- Hardened Dockerfiles / K8s manifests
- GitHub Actions deploy workflows with OIDC

## Rules

- Prefer IAM roles over static keys
- No secrets in repo or workflow logs
