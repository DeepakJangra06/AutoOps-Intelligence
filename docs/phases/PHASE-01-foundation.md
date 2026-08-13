# Phase 01 — Foundation

**Status:** Planned (not started)  
**Goal:** Bootable backend skeleton with validated config, Prisma schema stub, health endpoint, and local PostgreSQL via Compose.

## Will create / change

- `apps/api` Express + TypeScript entry (`src/index.ts`, `src/app.ts`) — scaffold done
- `apps/api/src/config` — env schema — scaffold done
- `apps/api/prisma/schema.prisma` — initial models (next)
- `docker-compose.yml` — Postgres + service containers — scaffold done
- Expand beyond health routes in subsequent foundation tasks

## Out of scope

Auth, GitHub, generators, ML, healing, frontend app bootstrap.
