import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { defaultHealthScoringSystem, HealthScoringSystem } from "../../services/healthScoring.js";
import { monitoringService } from "../../services/monitoring.service.js";

describe("Health Scoring System", () => {
  test("computes perfect 100 health score for pristine application metrics", () => {
    const result = defaultHealthScoringSystem.calculateHealthScore({
      errorRate: 0.0,
      latency: 50,
      cpuUsage: 30.0,
      memoryUsage: 40.0,
      containerRestarts: 0,
    });

    assert.equal(result.healthScore, 100);
    assert.equal(result.status, "healthy");
    assert.equal(result.penalties.totalPenalty, 0);
  });

  test("calculates penalties for error rate, excess latency, resource pressure, and restarts", () => {
    const result = defaultHealthScoringSystem.calculateHealthScore({
      errorRate: 5.0, // penalty: min(40, 5 * 4) = 20
      latency: 200, // penalty: min(30, (200 - 100) * 0.1) = 10
      cpuUsage: 80.0, // excess 10 * 0.5 = 5
      memoryUsage: 90.0, // excess 10 * 0.5 = 5 (resource total = 10)
      containerRestarts: 1, // penalty: 10
    });

    assert.equal(result.penalties.errorRatePenalty, 20);
    assert.equal(result.penalties.latencyPenalty, 10);
    assert.equal(result.penalties.resourcePenalty, 10);
    assert.equal(result.penalties.restartPenalty, 10);
    assert.equal(result.penalties.totalPenalty, 50);
    assert.equal(result.healthScore, 50);
    assert.equal(result.status, "degraded");
  });

  test("allows custom penalty weights and cap limits", () => {
    const customSystem = new HealthScoringSystem({
      errorRateMultiplier: 10.0,
      restartPenaltyPerInstance: 25.0,
    });

    const result = customSystem.calculateHealthScore({
      errorRate: 2.0, // penalty: 2 * 10 = 20
      latency: 50,
      cpuUsage: 20,
      memoryUsage: 20,
      containerRestarts: 2, // penalty: 2 * 25 = 50 (cap 30) -> 30
    });

    assert.equal(result.penalties.errorRatePenalty, 20);
    assert.equal(result.penalties.restartPenalty, 30);
    assert.equal(result.healthScore, 50);
  });
});

describe("Monitoring Service & Prometheus Exporter", () => {
  test("generates valid Prometheus exposition text metrics", async () => {
    const metrics = await monitoringService.getMetrics("prj_test_1");

    assert.equal(typeof metrics.cpuUsageRatio, "number");
    assert.equal(typeof metrics.memoryUsagePercent, "number");
    assert.equal(typeof metrics.requestCountTotal, "number");
    assert.equal(typeof metrics.responseLatencyMs, "number");
    assert.equal(typeof metrics.http4xxErrorsTotal, "number");
    assert.equal(typeof metrics.http5xxErrorsTotal, "number");
    assert.equal(typeof metrics.containerRestartsTotal, "number");
    assert.equal(typeof metrics.applicationHealthScore, "number");
    assert.equal(typeof metrics.rawPrometheusText, "string");
    assert.ok(metrics.rawPrometheusText?.includes("autoops_cpu_usage_ratio"));
    assert.ok(metrics.rawPrometheusText?.includes("autoops_application_health_score"));
  });

  test("retrieves health summary and history time-series", async () => {
    const summary = await monitoringService.getHealthSummary("prj_test_1");
    assert.equal(summary.projectId, "prj_test_1");
    assert.ok(["healthy", "degraded", "unhealthy"].includes(summary.status));

    const history = await monitoringService.getHealthHistory("prj_test_1", 10);
    assert.ok(history.length > 0);
    assert.equal(typeof history[0].healthScore, "number");
  });
});
