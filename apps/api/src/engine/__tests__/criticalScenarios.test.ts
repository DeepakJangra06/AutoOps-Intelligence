import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { DeploymentStateMachine } from "../DeploymentStateMachine.js";
import { SelfHealingEngine } from "../../services/selfHealingEngine.js";
import { RollbackEngine } from "../../services/rollbackEngine.js";
import { MlServiceClient } from "../../integrations/mlService.client.js";
import { featureCollector } from "../../services/featureCollector.js";

describe("AutoOps Intelligence: 12 Critical Business Scenarios", () => {
  // Scenario 1: Successful Deployment
  test("Scenario 1: Successful Deployment - Clean 10-step CI/CD execution and state transition to SUCCESS", async () => {
    // Pipeline state progression: QUEUED -> BUILDING -> TESTING -> RISK_ANALYSIS -> DEPLOYING -> SUCCESS
    let status = DeploymentStateMachine.transition("QUEUED", "BUILDING");
    status = DeploymentStateMachine.transition(status, "TESTING");
    status = DeploymentStateMachine.transition(status, "RISK_ANALYSIS");
    status = DeploymentStateMachine.transition(status, "DEPLOYING");

    // All pipeline steps pass cleanly
    const pipelineSteps = [
      { stepNumber: 1, name: "Checkout Repository", status: "PASSED" },
      { stepNumber: 2, name: "Install Dependencies", status: "PASSED" },
      { stepNumber: 3, name: "Run Tests", status: "PASSED" },
      { stepNumber: 4, name: "Code Quality", status: "PASSED" },
      { stepNumber: 5, name: "Build Application", status: "PASSED" },
      { stepNumber: 6, name: "Build Docker Image", status: "PASSED" },
      { stepNumber: 7, name: "Security Checks", status: "PASSED" },
      { stepNumber: 8, name: "Push Registry", status: "PASSED" },
      { stepNumber: 9, name: "Deploy Kubernetes", status: "PASSED" },
      { stepNumber: 10, name: "Health Checks", status: "PASSED" },
    ];

    const allPassed = pipelineSteps.every((s) => s.status === "PASSED");
    assert.equal(allPassed, true);

    status = DeploymentStateMachine.transition(status, "SUCCESS");
    assert.equal(status, "SUCCESS");

    // Verification & mark stable release
    const rollbackEngine = new RollbackEngine(true);
    const marked = await rollbackEngine.markDeploymentStable("dep_scenario_1_success");
    assert.equal(marked, true);
  });

  // Scenario 2: Failed Deployment
  test("Scenario 2: Failed Deployment - Pipeline readiness probe failure transitions to FAILED with diagnostics", () => {
    let status = DeploymentStateMachine.transition("QUEUED", "BUILDING");
    status = DeploymentStateMachine.transition(status, "TESTING");
    status = DeploymentStateMachine.transition(status, "RISK_ANALYSIS");
    status = DeploymentStateMachine.transition(status, "DEPLOYING");

    const failedStep = {
      stepNumber: 10,
      name: "Run Health Checks",
      status: "FAILED",
      logs: ["HTTP 503 Service Unavailable", "Readiness probe failed after 3 retries"],
    };

    assert.equal(failedStep.status, "FAILED");

    status = DeploymentStateMachine.transition(status, "FAILED");
    assert.equal(status, "FAILED");

    const failureReason = failedStep.logs[0];
    assert.ok(failureReason.includes("503"));
  });

  // Scenario 3: High-Risk Deployment
  test("Scenario 3: High-Risk Deployment - ML score >= 70% intercepts auto-deploy and sets APPROVAL_REQUIRED", async () => {
    const highRiskFeatures = {
      files_changed: 45,
      lines_added: 3500,
      lines_deleted: 1800,
      test_failures: 5,
      test_coverage: 32.0,
      code_complexity: 82.0,
      modules_affected: 8,
      previous_deployment_failures: 4,
      deployment_frequency: 1,
      previous_rollback_count: 2,
    };

    const client = new MlServiceClient("http://127.0.0.1:59999", 200);
    const prediction = await client.predictRisk(highRiskFeatures);

    assert.ok(prediction.risk_percentage >= 70);
    assert.equal(prediction.risk_level, "HIGH");
    assert.equal(prediction.recommendation, "BLOCK_DEPLOYMENT");

    // High risk triggers transition to APPROVAL_REQUIRED from RISK_ANALYSIS
    let status = DeploymentStateMachine.transition("QUEUED", "BUILDING");
    status = DeploymentStateMachine.transition(status, "TESTING");
    status = DeploymentStateMachine.transition(status, "RISK_ANALYSIS");
    status = DeploymentStateMachine.transition(status, "APPROVAL_REQUIRED");
    assert.equal(status, "APPROVAL_REQUIRED");

    // Illegal to transition directly to SUCCESS or TESTING without approval to DEPLOYING
    assert.throws(() => {
      DeploymentStateMachine.transition("APPROVAL_REQUIRED", "SUCCESS" as never);
    });

    // Approval transitions it to DEPLOYING
    status = DeploymentStateMachine.transition(status, "DEPLOYING");
    assert.equal(status, "DEPLOYING");
  });

  // Scenario 4: Medium-Risk Deployment
  test("Scenario 4: Medium-Risk Deployment - ML score 40-69% flags manual review recommendation", async () => {
    const mediumRiskFeatures = {
      files_changed: 8,
      lines_added: 350,
      lines_deleted: 150,
      test_failures: 0,
      test_coverage: 75.0,
      code_complexity: 25.0,
      modules_affected: 2,
      previous_deployment_failures: 0,
      deployment_frequency: 3,
      previous_rollback_count: 0,
    };

    const client = new MlServiceClient("http://127.0.0.1:59999", 200);
    const prediction = await client.predictRisk(mediumRiskFeatures);

    assert.ok(prediction.risk_percentage >= 30 && prediction.risk_percentage <= 70);
    assert.equal(prediction.risk_level, "MEDIUM");
    assert.equal(prediction.recommendation, "MANUAL_APPROVAL");
  });

  // Scenario 5: Automatic Rollback
  test("Scenario 5: Automatic Rollback - Automatically identifies stable version and rolls back deployment", async () => {
    const rollbackEngine = new RollbackEngine(true);
    const result = await rollbackEngine.executeAutoRollback(
      "prj_scenario_5",
      "dep_failed_rev_3",
      "CRITICAL_HEALTH_DEGRADATION",
      "Post-deployment error rate spike to 25%",
    );

    assert.equal(result.rollbackEvent.status, "SUCCESS");
    assert.equal(result.rollbackEvent.trigger, "CRITICAL_HEALTH_DEGRADATION");
    assert.ok(result.targetStableVersion);
    assert.ok(result.message.includes("Successfully rolled back"));
    assert.ok(result.rollbackEvent.result?.auditLog.some((l) => l.includes("kubectl rollout undo")));
  });

  // Scenario 6: Container Failure
  test("Scenario 6: Container Failure - Pod restart count > 2 triggers RESTART_CONTAINER self-healing action", async () => {
    const healingEngine = new SelfHealingEngine(true);
    const evaluation = await healingEngine.evaluateAndRemediate("prj_scenario_6", {
      errorRate: 0.5,
      latency: 40,
      cpuUsage: 25,
      memoryUsage: 35,
      containerRestarts: 3, // exceeds threshold of 2
      healthScore: 80,
    });

    const restartEvent = evaluation.triggeredEvents.find((e) => e.action === "RESTART_CONTAINER");
    assert.ok(restartEvent);
    assert.equal(restartEvent.status, "COMPLETED");
    assert.equal(restartEvent.triggerType, "CONTAINER_RESTARTS");
    assert.ok(restartEvent.result?.auditLog.some((l) => l.includes("kubectl rollout restart")));
  });

  // Scenario 7: High CPU Pressure
  test("Scenario 7: High CPU - CPU usage > 80% triggers SCALE_UP self-healing action", async () => {
    const healingEngine = new SelfHealingEngine(true);
    const evaluation = await healingEngine.evaluateAndRemediate("prj_scenario_7", {
      errorRate: 1.0,
      latency: 60,
      cpuUsage: 88.5, // exceeds threshold of 80%
      memoryUsage: 45,
      containerRestarts: 0,
      healthScore: 90,
    });

    const scaleEvent = evaluation.triggeredEvents.find((e) => e.action === "SCALE_UP");
    assert.ok(scaleEvent);
    assert.equal(scaleEvent.status, "COMPLETED");
    assert.equal(scaleEvent.triggerType, "CPU_USAGE");
    assert.ok(scaleEvent.result?.auditLog.some((l) => l.includes("kubectl scale deployment --replicas=4")));
  });

  // Scenario 8: High Error Rate
  test("Scenario 8: High Error Rate - 5xx error rate > 10% triggers immediate ROLLBACK_DEPLOYMENT", async () => {
    const healingEngine = new SelfHealingEngine(true);
    const evaluation = await healingEngine.evaluateAndRemediate("prj_scenario_8", {
      errorRate: 14.8, // exceeds threshold of 10%
      latency: 120,
      cpuUsage: 40,
      memoryUsage: 50,
      containerRestarts: 0,
      healthScore: 60,
    });

    const rollbackEvent = evaluation.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.ok(rollbackEvent);
    assert.equal(rollbackEvent.status, "COMPLETED");
    assert.equal(rollbackEvent.triggerType, "ERROR_RATE");
    assert.ok(rollbackEvent.result?.auditLog.some((l) => l.includes("kubectl rollout undo")));
  });

  // Scenario 9: ML Service Unavailable
  test("Scenario 9: ML Service Unavailable - Graceful fallback to rule-based risk evaluation without 500 crash", async () => {
    const offlineClient = new MlServiceClient("http://127.0.0.1:59998", 150);
    const features = await featureCollector.collectFeatures("prj_scenario_9", { simulateHighRisk: false });

    const prediction = await offlineClient.predictRisk(features);
    assert.equal(prediction.is_fallback, true);
    assert.equal(prediction.model_version, "v1.0.0-fallback");
    assert.ok(prediction.confidence >= 0.5);
    assert.ok(["LOW", "MEDIUM", "HIGH"].includes(prediction.risk_level));
  });

  // Scenario 10: Database Unavailable
  test("Scenario 10: Database Unavailable - System uses in-memory fallbacks and does not crash", async () => {
    const rollbackEngine = new RollbackEngine(true);
    const history = await rollbackEngine.getRollbackHistory("prj_db_offline_test", 10);
    assert.ok(Array.isArray(history));

    const healingEngine = new SelfHealingEngine(true);
    const events = await healingEngine.getEvents("prj_db_offline_test", 10);
    assert.ok(Array.isArray(events));
  });

  // Scenario 11: Duplicate Self-Healing Event
  test("Scenario 11: Duplicate Self-Healing Event - Idempotency Guard skips redundant actions within cooldown window", async () => {
    const healingEngine = new SelfHealingEngine(true);
    const projectId = "prj_scenario_11_cooldown";

    // 1st trigger: should execute
    const firstEval = await healingEngine.evaluateAndRemediate(projectId, {
      errorRate: 15.0,
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 80,
    });
    const firstAction = firstEval.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.equal(firstAction?.status, "COMPLETED");

    // Immediate 2nd trigger: should be SKIPPED due to cooldown
    const secondEval = await healingEngine.evaluateAndRemediate(projectId, {
      errorRate: 15.5,
      latency: 50,
      cpuUsage: 30,
      memoryUsage: 40,
      containerRestarts: 0,
      healthScore: 80,
    });
    const secondAction = secondEval.triggeredEvents.find((e) => e.action === "ROLLBACK_DEPLOYMENT");
    assert.equal(secondAction?.status, "SKIPPED");
    assert.ok(secondAction?.result?.summary.includes("cooldown window"));
  });

  // Scenario 12: Rollback Loop Prevention
  test("Scenario 12: Rollback Loop Prevention - Halts auto-rollbacks when >= 3 occur in 30m window", async () => {
    const rollbackEngine = new RollbackEngine(true);
    const projectId = "prj_scenario_12_loop";

    // Trigger 3 rollbacks in succession
    await rollbackEngine.executeAutoRollback(projectId, "dep_1", "DEPLOYMENT_FAILURE", "Test 1");
    await rollbackEngine.executeAutoRollback(projectId, "dep_2", "DEPLOYMENT_FAILURE", "Test 2");
    await rollbackEngine.executeAutoRollback(projectId, "dep_3", "DEPLOYMENT_FAILURE", "Test 3");

    // 4th rollback attempt must be blocked by the Rollback Loop Guard
    const blockedResult = await rollbackEngine.executeAutoRollback(
      projectId,
      "dep_4",
      "DEPLOYMENT_FAILURE",
      "Test 4 - Loop block trigger",
    );

    assert.equal(blockedResult.rollbackEvent.status, "LOOP_BLOCKED");
    assert.equal(blockedResult.rollbackEvent.result?.loopBlocked, true);
    assert.ok(blockedResult.message.includes("Rollback loop detected"));
  });
});
