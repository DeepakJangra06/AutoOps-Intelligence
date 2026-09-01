# AutoOps Intelligence — Kubernetes Deployment Guide

This document covers deploying, configuring, and managing the **AutoOps Intelligence** platform across Kubernetes clusters (**Local / Minikube**, **Staging**, and **Production**) using declarative **Kustomize** overlays.

---

## 1. Architecture Overview

The Kubernetes deployment layout partitions the platform into isolated microservices with internal ClusterIP discovery, persistent storage, autoscaling policies, and Ingress routing:

```
                                 ┌─────────────────────────┐
                                 │   Kubernetes Ingress    │
                                 │  (app.autoops.io / TLS) │
                                 └────────────┬────────────┘
                                              │
                     ┌────────────────────────┴────────────────────────┐
                     │ /                                               │ /api, /health
                     ▼                                                 ▼
        ┌─────────────────────────┐                       ┌─────────────────────────┐
        │     web (Frontend)      │                       │      api (Backend)      │
        │   ClusterIP / Port 80   │                       │  ClusterIP / Port 4000  │
        └─────────────────────────┘                       └────────────┬────────────┘
                                                                       │
                                           ┌───────────────────────────┴───────────────────────────┐
                                           │                                                       │
                                           ▼                                                       ▼
                              ┌─────────────────────────┐                             ┌─────────────────────────┐
                              │    ml-service (ML)      │                             │   postgres (Database)   │
                              │  ClusterIP / Port 8000  │                             │  ClusterIP / Port 5432  │
                              └────────────┬────────────┘                             └────────────┬────────────┘
                                           │                                                       │
                                           ▼                                                       ▼
                              ┌─────────────────────────┐                             ┌─────────────────────────┐
                              │  autoops-ml-models-pvc  │                             │  autoops-postgres-pvc   │
                              │     (5Gi Storage)       │                             │     (10Gi Storage)      │
                              └─────────────────────────┘                             └─────────────────────────┘
```

---

## 2. Directory Structure

```
infrastructure/kubernetes/
├── base/
│   ├── namespace.yaml
│   ├── configmap.yaml
│   ├── secret-template.yaml
│   ├── postgres/
│   │   ├── postgres-pvc.yaml
│   │   ├── postgres-deployment.yaml
│   │   └── postgres-service.yaml
│   ├── api/
│   │   ├── api-deployment.yaml
│   │   └── api-service.yaml
│   ├── ml-service/
│   │   ├── ml-service-pvc.yaml
│   │   ├── ml-service-deployment.yaml
│   │   └── ml-service-service.yaml
│   ├── web/
│   │   ├── web-deployment.yaml
│   │   └── web-service.yaml
│   ├── ingress/
│   │   └── ingress.yaml
│   ├── hpa/
│   │   └── hpa.yaml
│   └── kustomization.yaml
├── overlays/
│   ├── local/          # Minikube / Kind / Docker Desktop
│   ├── staging/        # Staging cluster (staging.autoops.io)
│   └── production/     # Production cluster (app.autoops.io)
└── jobs/
    └── prisma-migrate-job.yaml
```

---

## 3. Environment Comparison Matrix

| Feature | Local (`overlays/local`) | Staging (`overlays/staging`) | Production (`overlays/production`) |
|---|---|---|---|
| **Replicas** | 1 per service | 2 per service | 3+ baseline per service |
| **API Resources (Req / Limit)** | 200m / 1000m CPU, 256Mi / 512Mi RAM | 200m / 1000m CPU, 256Mi / 512Mi RAM | 500m / 2000m CPU, 512Mi / 1.5Gi RAM |
| **ML Resources (Req / Limit)** | 300m / 1500m CPU, 512Mi / 1.5Gi RAM | 300m / 1500m CPU, 512Mi / 1.5Gi RAM | 1000m / 4000m CPU, 1Gi / 3Gi RAM |
| **Ingress Domain** | `autoops.local` | `staging.autoops.io` | `app.autoops.io` |
| **SSL / TLS** | Self-signed / Local Secret | Let's Encrypt Staging | Let's Encrypt Production + Strict Headers |
| **High Availability** | Single node | Multi-pod HPA (min 2, max 5) | Multi-pod HPA (min 3, max 10) + PodDisruptionBudget + Pod Anti-Affinity |

---

## 4. Deployment Instructions

### Step 1: Provision Secrets Securely
Never commit production secrets to Git. Create secrets dynamically via `kubectl`:

```bash
# 1. Ensure the autoops namespace exists
kubectl apply -f infrastructure/kubernetes/base/namespace.yaml

# 2. Create the secret in the namespace
kubectl create secret generic autoops-secrets \
  --namespace=autoops \
  --from-literal=POSTGRES_USER=autoops \
  --from-literal=POSTGRES_PASSWORD="<STRONG_PASSWORD>" \
  --from-literal=DATABASE_URL="postgresql://autoops:<STRONG_PASSWORD>@postgres.autoops.svc.cluster.local:5432/autoops?schema=public" \
  --from-literal=JWT_ACCESS_SECRET="<32_CHAR_JWT_ACCESS_KEY>" \
  --from-literal=JWT_REFRESH_SECRET="<32_CHAR_JWT_REFRESH_KEY>" \
  --from-literal=GITHUB_TOKEN="<OPTIONAL_GITHUB_TOKEN>" \
  --dry-run=client -o yaml | kubectl apply -f -
```

*(For staging or production overlays with prefixes, name the secret `staging-autoops-secrets` or `prod-autoops-secrets`).*

---

### Step 2: Deploy Desired Environment

#### Local Development:
```bash
kubectl apply -k infrastructure/kubernetes/overlays/local
```

#### Staging Cluster:
```bash
kubectl apply -k infrastructure/kubernetes/overlays/staging
```

#### Production Cluster:
```bash
kubectl apply -k infrastructure/kubernetes/overlays/production
```

---

### Step 3: Run Database Migrations

Apply database schema migrations via the Kubernetes batch Job:

```bash
kubectl apply -f infrastructure/kubernetes/jobs/prisma-migrate-job.yaml
```

Check migration job completion:
```bash
kubectl wait --for=condition=complete job/prisma-db-migrate -n autoops --timeout=120s
kubectl logs job/prisma-db-migrate -n autoops
```

---

## 5. Verification & Health Monitoring

### Check Pod Status and Probes
```bash
kubectl get pods -n autoops -o wide
```

### Inspect Pod Logs
```bash
# API logs
kubectl logs -n autoops -l app.kubernetes.io/name=api --tail=100 -f

# ML service logs
kubectl logs -n autoops -l app.kubernetes.io/name=ml-service --tail=100 -f
```

### Verify Horizontal Pod Autoscalers
```bash
kubectl get hpa -n autoops
```

### Verify Ingress and Endpoints
```bash
kubectl get ingress -n autoops
kubectl describe ingress prod-autoops-ingress -n autoops
```

---

## 6. Security Best Practices Enforced

1. **Non-Root Execution**: Containers run as non-root users (`runAsUser: 1000` for Node/Python apps, `runAsUser: 999` for PostgreSQL).
2. **Capability Dropping**: All Linux kernel capabilities are explicitly dropped (`drop: ["ALL"]`).
3. **Privilege Escalation Blocked**: `allowPrivilegeEscalation: false` is enforced across all workloads.
4. **Resilience & Fault Tolerance**:
   - Readiness & Liveness probes prevent routing traffic to uninitialized or failing containers.
   - `PodDisruptionBudget` ensures zero downtime during node maintenance or Kubernetes version upgrades in production.
   - Pod Anti-Affinity spreads replicas across distinct physical Kubernetes nodes.
