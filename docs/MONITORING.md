# Monitoring and health metrics

## Current data path

The API stores project health snapshots and calculates a health score. If no health snapshot is available, the current `MonitoringService` creates a synthetic sample and marks it `isMock: true`. History fallbacks are also synthetic. The metrics response derives counters from the current record and includes an `is_mock` label.

The API currently does not query Prometheus for live project telemetry, and it does not collect Docker or Kubernetes state. `PROMETHEUS_URL` is configured for the Compose environment, but a real ingestion/query adapter is not yet wired into the project monitoring service. Do not treat generated metrics as production observations.

## Health score

The score is clamped to `[0,100]`:

```text
healthScore = clamp(
  100
  - min(40, errorRate × 4)
  - min(30, max(0, latencyMs - 100) × 0.1)
  - min(20, max(0, cpuPercent - 70) × 0.5
           + max(0, memoryPercent - 80) × 0.5)
  - min(30, max(0, containerRestarts) × 10),
  0, 100
)
```

Default status classification:

- **unhealthy:** score below 50, error rate above 15%, or at least 3 container restarts
- **degraded:** not unhealthy and score below 80, error rate above 3%, or latency above 300 ms
- **healthy:** otherwise

These are application health-score rules, distinct from deployment-risk thresholds.

## API routes

All project routes require a bearer JWT and project access.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/projects/:id/health` | Current health record, score breakdown, and `isMock` |
| `GET` | `/api/projects/:id/metrics` | Metrics in JSON; add `?format=prometheus` for exposition text |
| `GET` | `/api/projects/:id/health-history?limit=N` | Recent snapshots or a mock history fallback |

The Prometheus configuration currently attempts to scrape `/api/projects/proj-default/metrics?format=prometheus`. That route is JWT-protected while the bundled scrape configuration does not provide a bearer token. Configure an authenticated scrape path or a dedicated internal metrics endpoint before relying on this target; its current presence does not establish a successful scrape.

## Incident investigation and recovery

Incident investigation can use the current health and metrics summaries, deployment and rollback records, and deployment pipeline logs. Application logs and Docker/Kubernetes status may be operator-provided. The report includes source availability and mock-data warnings.

Agentic recovery checks telemetry provenance and will not use mock health data to authorize live recovery. Recovery is simulation-first; see [SELF_HEALING.md](./SELF_HEALING.md).

## Local observability stack

Compose includes Prometheus and Grafana with provisioned dashboard/data-source configuration. Prometheus stores time-series data in a named volume; Grafana configuration/data also uses a named volume. Before interpreting dashboards operationally, validate scrape target health and replace/mock-label the telemetry source with a real collector.
