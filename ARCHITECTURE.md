# AutoOps Intelligence — System Architecture

**Full title:** AI-Powered Predictive and Self-Healing DevOps Automation Platform

This document defines the production architecture, service boundaries, and repository layout.  
Scaffold services expose health endpoints only — business logic lands phase by phase.

---

## 1. Repository layout

```
autoops-intelligence/
├── apps/
│   ├── web/                 # React + Vite + Tailwind
│   ├── api/                 # Node.js + Express + TypeScript
│   └── ml-service/          # Python + FastAPI + scikit-learn
├── packages/
│   ├── shared-types/        # Shared TypeScript contracts
│   └── config/              # Shared tooling configs
├── infrastructure/
│   ├── docker/
│   ├── kubernetes/
│   ├── terraform/
│   └── monitoring/
├── .github/workflows/
├── docs/
├── docker-compose.yml
├── .env.example
├── package.json             # npm workspaces root
└── README.md
```

---

## 2. Runtime topology

```
apps/web  ──JWT/HTTPS──►  apps/api  ──HTTP──►  apps/ml-service
                              │
                              ├── PostgreSQL (Compose / RDS)
                              └── GitHub / AWS / K8s (later phases)
```

---

## 3. Delivery phases

| Phase | Focus |
|---|---|
| 0 | Architecture & folder structure |
| 1 | API foundation (Prisma, config, health) — scaffold started |
| 2 | Auth & projects |
| 3 | GitHub analysis |
| 4 | Artifact generation |
| 5 | Risk ML |
| 6 | Monitoring |
| 7 | Self-healing |
| 8 | AWS hardening |

See `docs/phases/` for per-phase file plans.

---

## 4. Security

- Secrets via environment variables only (`.env.example` templates)
- Privileged tokens never exposed to the browser
- Input validation and JWT auth in later phases
- See `docs/security.md`
