import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { selfHealingEngine, SelfHealingEngine } from "../../services/selfHealingEngine.js";
import { selfHealingRulesManager, SelfHealingRulesManager } from "../../services/selfHealingRules.js";

describe("Self-Healing Rule Evaluation & Action Deduplication", () => {
  test("evaluates condition comparators correctly", () => {
    const mgr = new SelfHealingRulesManager();
    assert.equal(mgr.evaluateCondition(12.5, ">", 10.0), true);
    assert.equal(mgr.evaluateCondition(5.0, ">", 10.0), false);
    assert.equal(mgr.evaluateCondition(35, "<", 40), true);
    assert.equal(mgr.evaluateCondition(50, "<", 40), false);
  });

  test("triggers ROLLBACK_DEPLOYMENT action when error_rate exceeds threshold", async () => {
    const engine = new SelfHealingEngine(true);
    const result = await engine.evaluateAndRemediate("prj_test_healing_1", {
      errorRate: 14.5, // exceeds 10%
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 90,
    });

    assert.equal(result.isSafeMode, true);
    assert.ok(result.triggeredEvents.length >= 1);

    const rollbackEvent = result.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.ok(rollbackEvent);
    assert.equal(rollbackEvent.status, "COMPLETED");
    assert.equal(rollbackEvent.triggerType, "ERROR_RATE");
    assert.ok(rollbackEvent.result?.summary.includes("[SAFE SIMULATION MODE]"));
  });

  test("prevents duplicate actions within cooldown window (Idempotency Guard)", async () => {
    const engine = new SelfHealingEngine(true);

    // First trigger -> COMPLETED
    const firstResult = await engine.evaluateAndRemediate("prj_test_cooldown", {
      errorRate: 15.0,
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 90,
    });
    const firstEvent = firstResult.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.equal(firstEvent?.status, "COMPLETED");

    // Immediate second trigger -> SKIPPED due to cooldown
    const secondResult = await engine.evaluateAndRemediate("prj_test_cooldown", {
      errorRate: 16.0,
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 90,
    });
    const secondEvent = secondResult.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.equal(secondEvent?.status, "SKIPPED");
    assert.ok(secondEvent?.result?.summary.includes("cooldown window"));
  });

  test("triggers SCALE_UP when CPU usage exceeds threshold", async () => {
    const engine = new SelfHealingEngine(true);
    const result = await engine.evaluateAndRemediate("prj_test_cpu_scale", {
      errorRate: 1.0,
      latency: 50,
      cpuUsage: 88.0, // exceeds 80%
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 95,
    });

    const scaleEvent = result.triggeredEvents.find((e) => e.action === "SCALE_UP");
    assert.ok(scaleEvent);
    assert.equal(scaleEvent.status, "COMPLETED");
    assert.equal(scaleEvent.triggerType, "CPU_USAGE");
  });

  test("triggers RESTART_CONTAINER when container restart count exceeds threshold", async () => {
    const engine = new SelfHealingEngine(true);
    const result = await engine.evaluateAndRemediate("prj_test_restart", {
      errorRate: 1.0,
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 4, // > 2
      healthScore: 85,
    });

    const restartEvent = result.triggeredEvents.find((e) => e.action === "RESTART_CONTAINER");
    assert.ok(restartEvent);
    assert.equal(restartEvent.status, "COMPLETED");
    assert.equal(restartEvent.triggerType, "CONTAINER_RESTARTS");
  });

  test("allows configuring custom rule thresholds for a project", () => {
    const rules = selfHealingRulesManager.getRules("prj_custom_rules");
    const modified = rules.map((r) => (r.id === "rule_error_rate_rollback" ? { ...r, threshold: 5.0 } : r));

    const updated = selfHealingRulesManager.updateRules("prj_custom_rules", modified);
    const target = updated.find((r) => r.id === "rule_error_rate_rollback");
    assert.equal(target?.threshold, 5.0);
  });
});
