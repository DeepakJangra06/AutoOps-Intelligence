# AutoOps Intelligence — Docker & Containerization Guide

This document provides a comprehensive guide for containerizing and running the complete **AutoOps Intelligence** platform using Docker and Docker Compose.

---

## 1. Architecture & Service Topology

The AutoOps platform is orchestrated into 6 containerized services connected over an isolated bridge network (`autoops-network`):

```
                               ┌────────────────────────┐
                               │   Nginx / Vite Web     │
                               │   (Port 5173 / 80)     │
                               └───────────┬────────────┘
                                           │ HTTP
                                           ▼
┌──────────────────────┐       ┌────────────────────────┐       ┌──────────────────────┐
│  Prometheus Metrics  │◄──────┤   Express Backend API  ├──────►│   ML Risk Service    │
│     (Port 9090)      │       │      (Port 4000)       │       │     (Port 8000)      │
└──────────┬───────────┘       └───────────┬────────────┘       └──────────────────────┘
           │                               │ SQL
           ▼                               ▼
┌──────────────────────┐       ┌────────────────────────┐
│  Grafana Dashboards  │       │   PostgreSQL 16        │
│     (Port 3000)      │       │      (Port 5432)       │
└──────────────────────┘       └────────────────────────┘
```

### Services Summary

| Service | Container Name | Base Image / Build Stage | Port | Health Check |
|---|---|---|---|---|
| **Frontend** | `autoops-web` | Multi-stage: `node:20-alpine` ➔ `nginx:1.27-alpine` | `5173` | `wget http://localhost:80/healthz` |
| **Backend API** | `autoops-api` | Multi-stage: `node:20-alpine` (non-root `node`) | `4000` | Node `fetch('http://localhost:4000/health')` |
| **ML Service** | `autoops-ml-service` | Multi-stage: `python:3.12-slim` (non-root `appuser`) | `8000` | `curl http://localhost:8000/health` |
| **PostgreSQL** | `autoops-postgres` | `postgres:16-alpine` | `5432` | `pg_isready -U autoops -d autoops` |
| **Prometheus** | `autoops-prometheus` | `prom/prometheus:v2.51.0` | `9090` | `wget http://localhost:9090/-/healthy` |
| **Grafana** | `autoops-grafana` | `grafana/grafana:10.4.0` | `3000` | `curl http://localhost:3000/api/health` |

---

## 2. Quick Start

### Step 1: Environment Setup
Ensure your local environment configuration exists:
```bash
cp .env.example .env
```

### Step 2: Launch Production Stack
Build and spin up the complete 6-service production stack in detached mode:
```bash
npm run docker:up
# or
docker compose up -d --build
```

### Step 3: Run Database Migrations & Seeds
After the PostgreSQL and API containers become healthy:
```bash
docker compose exec api npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
```

---

## 3. Development Stack (Hot-Reloading)

To develop locally with live source-code bind mounts and hot reloading:

```bash
npm run docker:dev
# or
docker compose -f docker-compose.dev.yml up -d --build
```

In development mode:
- **Frontend**: Runs Vite dev server with Hot Module Replacement on port `5173`.
- **Backend API**: Runs `npx tsx watch` on port `4000` with Node inspector on port `9229`.
- **ML Service**: Runs `uvicorn --reload` on port `8000`.
- **PostgreSQL / Prometheus / Grafana**: Live database & monitoring dashboards.

To stop the development stack:
```bash
npm run docker:down:dev
# or
docker compose -f docker-compose.dev.yml down
```

---

## 4. Service Endpoints & Verification

| Component | URL | Credentials (if applicable) |
|---|---|---|
| **Web Dashboard** | [http://localhost:5173](http://localhost:5173) | - |
| **API Health** | [http://localhost:4000/health](http://localhost:4000/health) | - |
| **API Prometheus Metrics** | [http://localhost:4000/api/projects/proj-default/metrics?format=prometheus](http://localhost:4000/api/projects/proj-default/metrics?format=prometheus) | - |
| **ML Service Health** | [http://localhost:8000/health](http://localhost:8000/health) | - |
| **ML Service OpenAPI Docs** | [http://localhost:8000/docs](http://localhost:8000/docs) | - |
| **Prometheus Targets** | [http://localhost:9090/targets](http://localhost:9090/targets) | - |
| **Grafana UI** | [http://localhost:3000](http://localhost:3000) | `admin` / `admin` |

---

## 5. Persistent Storage Volumes

All stateful containers use named Docker volumes:

| Volume Name | Target Path | Purpose |
|---|---|---|
| `autoops_pg_data` | `/var/lib/postgresql/data` | PostgreSQL relational database storage |
| `autoops_prometheus_data` | `/prometheus` | Prometheus time-series metric data |
| `autoops_grafana_data` | `/var/lib/grafana` | Grafana preferences and dashboard states |
| `autoops_ml_models` | `/app/models` | Pre-trained model artifacts and registry |

---

## 6. Common Docker Commands Reference

### Check Container Status and Health
```bash
docker compose ps
```

### View Live Streaming Logs
```bash
# All services
docker compose logs -f

# Specific service
docker compose logs -f api
docker compose logs -f ml-service
docker compose logs -f web
```

### Stop All Containers
```bash
npm run docker:down
# or
docker compose down
```

### Stop and Wipe Persistent Volumes
```bash
docker compose down -v
```

### Rebuild a Specific Service
```bash
docker compose build api --no-cache
docker compose up -d --no-deps api
```

---

## 7. Security Best Practices Implemented

1. **Non-Root Execution**:
   - API container runs as standard `node` user (UID 1000).
   - ML service runs as `appuser:appgroup` (UID 1000).
   - Grafana runs as `grafana` user (UID 472).
2. **Minimal Base Images**:
   - Node services use `node:20-alpine`.
   - Web server uses `nginx:1.27-alpine`.
   - ML service uses `python:3.12-slim`.
3. **Multi-Stage Builds**: Build tooling and dev dependencies are discarded in final runner images.
4. **Secret Isolation**: Secrets and credentials are passed via environment variables, never baked into image layers.
