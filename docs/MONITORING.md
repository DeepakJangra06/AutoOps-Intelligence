# Application Monitoring & Prometheus Metrics Documentation

## Abstract
This document outlines the architecture for the **Application Monitoring Module** within AutoOps. The module collects runtime telemetry signals, exports Prometheus-compatible metric series, computes a configurable application health score, and provides REST API endpoints and time-series visualization charts.

---

## 1. Tracked Telemetry Signals & Prometheus Metrics

The monitoring engine tracks 8 core application health and runtime telemetry signals:

| Signal | Prometheus Metric Identifier | Type | Description |
| :--- | :--- | :--- | :--- |
| **CPU Usage** | `autoops_cpu_usage_ratio` | Gauge | Normalized CPU usage ratio ($0.0 - 1.0$). |
| **Memory Usage** | `autoops_memory_usage_percent` | Gauge | Container RAM consumption percentage ($0 - 100\%$). |
| **Request Count** | `autoops_http_requests_total` | Counter | Total cumulative HTTP requests served. |
| **Response Latency** | `autoops_http_response_latency_milliseconds` | Gauge | Average HTTP response latency in milliseconds. |
| **HTTP 4xx Errors** | `autoops_http_requests_4xx_total` | Counter | Cumulative count of HTTP 4xx client errors. |
| **HTTP 5xx Errors** | `autoops_http_requests_5xx_total` | Counter | Cumulative count of HTTP 5xx server errors. |
| **Container Restarts** | `autoops_container_restarts_total` | Counter | Cumulative container crash/restart events. |
| **Application Health** | `autoops_application_health_score` | Gauge | Overall calculated Health Score ($0 - 100$). |

---

## 2. Configurable Health Scoring System

Application health is computed using a weighted penalty deduction formula:

$$\text{Health Score} = \text{clamp}\left(100 - P_{\text{error}} - P_{\text{latency}} - P_{\text{resource}} - P_{\text{restart}}, 0, 100\right)$$

### Penalty Functions & Cap Thresholds

1. **Error Rate Penalty ($P_{\text{error}}$)**:
   $$P_{\text{error}} = \min\left(40, \text{errorRate} \times 4.0\right)$$
   *(Deducts 4 points per 1% error rate; capped at 40 points)*

2. **Response Latency Penalty ($P_{\text{latency}}$)**:
   $$P_{\text{latency}} = \min\left(30, \max(0, \text{latency} - 100) \times 0.1\right)$$
   *(Deducts 1 point per 10ms exceeding 100ms baseline; capped at 30 points)*

3. **Resource Usage Penalty ($P_{\text{resource}}$)**:
   $$P_{\text{resource}} = \min\left(20, \max(0, \text{cpuUsage} - 70) \times 0.5 + \max(0, \text{memoryUsage} - 80) \times 0.5\right)$$
   *(Deducts 0.5 points per % CPU over 70% and RAM over 80%; capped at 20 points)*

4. **Container Restart Penalty ($P_{\text{restart}}$)**:
   $$P_{\text{restart}} = \min\left(30, \text{containerRestarts} \times 10\right)$$
   *(Deducts 10 points per container restart event; capped at 30 points)*

### Health Status Categories
- **`healthy`**: Health Score $\ge 80$, Error Rate $< 3\%$, Latency $< 300\text{ms}$.
- **`degraded`**: Health Score $50 - 79$, Error Rate $3 - 15\%$, or Latency $> 300\text{ms}$.
- **`unhealthy`**: Health Score $< 50$, Error Rate $> 15\%$, or Container Restarts $\ge 3$.

---

## 3. Monitoring REST APIs

### `GET /api/projects/:id/health`
Returns current `ApplicationHealthRecord`, overall health score, status badge (`healthy`, `degraded`, `unhealthy`), penalty weights, and `isMock` indicator.

### `GET /api/projects/:id/metrics`
Returns runtime metrics breakdown in JSON format. Accepts `?format=prometheus` to return standard Prometheus text exposition payload.

### `GET /api/projects/:id/health-history`
Returns time-series array of historical `ApplicationHealthRecord` entries for rendering frontend charts. Accepts optional `?limit=N` parameter (default 20).

---

## 4. Separation of Mock vs Real Monitoring Telemetry

> [!IMPORTANT]
> **Data Source Disambiguation**:
> To ensure operational transparency, telemetry metrics include an explicit boolean flag `isMock`.
> When real Prometheus endpoints (`PROMETHEUS_URL`) are not configured, mock telemetry is generated using realistic statistical noise.
> Mock data is explicitly labeled with `[MOCK MONITORING]` in UI banners and `is_mock="true"` tags in Prometheus exposition headers.
