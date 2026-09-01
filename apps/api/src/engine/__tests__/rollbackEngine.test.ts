import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { rollbackEngine, RollbackEngine } from "../../services/rollbackEngine.js";

describe("Automatic Deployment Rollback Engine & Stable Release Lifecycle", () => {
  test("identifies current stable deployment release for a project", async () => {
    const stable = await rollbackEngine.getPreviousStableDeployment("prj_test_rollback_1");
    assert.ok(stable);
    assert.equal(typeof stable.id, "string");
    assert.equal(typeof stable.version, "string");
  });

  test("executes automated rollback across triggers in Safe Simulation Mode", async () => {
    const engine = new RollbackEngine(true);
    const triggers = [
      "DEPLOYMENT_FAILURE",
      "CRITICAL_HEALTH_DEGRADATION",
      "HIGH_ERROR_RATE",
      "FAILED_HEALTH_CHECK",
      "SELF_HEALING_ENGINE",
    ] as const;

    for (const trigger of triggers) {
      const result = await engine.executeAutoRollback(
        `prj_trigger_${trigger}`,
        `dep_failed_${trigger}`,
        trigger,
        `Automated test simulation for trigger ${trigger}`,
      );

      assert.equal(result.rollbackEvent.status, "SUCCESS");
      assert.equal(result.rollbackEvent.trigger, trigger);
      assert.ok(result.rollbackEvent.result?.summary.includes("[SAFE SIMULATION MODE]"));
    }
  });

  test("halts automatic rollback when Rollback Loop Guard detects repeated rollbacks (>= 3 in 30m window)", async () => {
    const engine = new RollbackEngine(true);
    const projectId = "prj_rollback_loop_test";

    // Simulate 3 successful rollbacks in short succession
    await engine.executeAutoRollback(projectId, "dep_1", "DEPLOYMENT_FAILURE", "Test 1");
    await engine.executeAutoRollback(projectId, "dep_2", "DEPLOYMENT_FAILURE", "Test 2");
    await engine.executeAutoRollback(projectId, "dep_3", "DEPLOYMENT_FAILURE", "Test 3");

    // 4th rollback attempt should be BLOCKED by Rollback Loop Guard
    const blockedResult = await engine.executeAutoRollback(
      projectId,
      "dep_4",
      "DEPLOYMENT_FAILURE",
      "Test 4 - Should be blocked by loop guard",
    );

    assert.equal(blockedResult.rollbackEvent.status, "LOOP_BLOCKED");
    assert.equal(blockedResult.rollbackEvent.result?.loopBlocked, true);
    assert.ok(blockedResult.message.includes("Rollback loop detected"));
  });

  test("marks deployment as stable after verification period", async () => {
    const res = await rollbackEngine.markDeploymentStable("dep_test_mark_stable");
    assert.equal(res, true);
  });
});
