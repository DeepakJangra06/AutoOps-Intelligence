import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { detectIncidentAnomalies } from "../../services/incidentInvestigation.service.js";
import { investigateIncidentSchema } from "../../validators/incident.validators.js";

describe("Incident investigation evidence handling", () => {
  test("reports each metric anomaly at its configured threshold", () => {
    const anomalies = detectIncidentAnomalies({
      id: "health-1",
      projectId: "project-1",
      healthScore: 40,
      errorRate: 5,
      latency: 1000,
      cpuUsage: 85,
      memoryUsage: 90,
      containerRestarts: 3,
      isMock: false,
      timestamp: "2026-01-01T00:00:00.000Z",
    });

    assert.equal(anomalies.length, 5);
    assert.ok(anomalies.some((item) => item.includes("Error rate")));
    assert.ok(anomalies.some((item) => item.includes("Response latency")));
    assert.ok(anomalies.some((item) => item.includes("CPU utilization")));
    assert.ok(anomalies.some((item) => item.includes("Memory utilization")));
    assert.ok(anomalies.some((item) => item.includes("restart count")));
  });

  test("does not infer anomalies from absent or below-threshold telemetry", () => {
    assert.deepEqual(detectIncidentAnomalies(null), []);
    assert.deepEqual(
      detectIncidentAnomalies({
        id: "health-2",
        projectId: "project-1",
        healthScore: 100,
        errorRate: 4.99,
        latency: 999,
        cpuUsage: 84.99,
        memoryUsage: 89.99,
        containerRestarts: 2,
        isMock: false,
        timestamp: "2026-01-01T00:00:00.000Z",
      }),
      [],
    );
  });

  test("bounds operator-provided evidence and requires an incident summary", () => {
    const valid = investigateIncidentSchema.safeParse({
      projectId: "project-1",
      incidentSummary: "Elevated server errors",
      applicationLogs: ["ERROR request failed"],
    });
    const tooManyLogs = investigateIncidentSchema.safeParse({
      projectId: "project-1",
      incidentSummary: "Elevated server errors",
      applicationLogs: Array.from({ length: 101 }, () => "ERROR request failed"),
    });
    const missingSummary = investigateIncidentSchema.safeParse({ projectId: "project-1" });

    assert.equal(valid.success, true);
    assert.equal(tooManyLogs.success, false);
    assert.equal(missingSummary.success, false);
  });
});
