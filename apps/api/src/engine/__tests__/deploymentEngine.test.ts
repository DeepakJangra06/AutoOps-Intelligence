import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { DeploymentStateMachine } from "../DeploymentStateMachine.js";
import { DeploymentPipelineRunner } from "../DeploymentPipelineRunner.js";

describe("Deployment State Machine", () => {
  test("allows valid state transitions", () => {
    assert.equal(DeploymentStateMachine.canTransition("QUEUED", "BUILDING"), true);
    assert.equal(DeploymentStateMachine.canTransition("BUILDING", "TESTING"), true);
    assert.equal(DeploymentStateMachine.canTransition("TESTING", "RISK_ANALYSIS"), true);
    assert.equal(DeploymentStateMachine.canTransition("RISK_ANALYSIS", "APPROVAL_REQUIRED"), true);
    assert.equal(DeploymentStateMachine.canTransition("RISK_ANALYSIS", "DEPLOYING"), true);
    assert.equal(DeploymentStateMachine.canTransition("APPROVAL_REQUIRED", "DEPLOYING"), true);
    assert.equal(DeploymentStateMachine.canTransition("DEPLOYING", "SUCCESS"), true);
    assert.equal(DeploymentStateMachine.canTransition("SUCCESS", "ROLLED_BACK"), true);
    assert.equal(DeploymentStateMachine.canTransition("FAILED", "ROLLED_BACK"), true);
  });

  test("rejects invalid state transitions", () => {
    assert.equal(DeploymentStateMachine.canTransition("QUEUED", "SUCCESS"), false);
    assert.equal(DeploymentStateMachine.canTransition("TESTING", "ROLLED_BACK"), false);
    assert.equal(DeploymentStateMachine.canTransition("ROLLED_BACK", "BUILDING"), false);

    assert.throws(() => {
      DeploymentStateMachine.transition("QUEUED", "SUCCESS");
    }, (err: any) => err.code === "INVALID_STATE_TRANSITION");
  });
});

describe("Deployment Pipeline Runner", () => {
  const runner = new DeploymentPipelineRunner();

  test("initializes standard 10-step pipeline workflow", () => {
    const steps = runner.initializeSteps();
    assert.equal(steps.length, 10);
    assert.equal(steps[0].name, "Checkout Repository");
    assert.equal(steps[4].name, "Build Application");
    assert.equal(steps[7].name, "Push Docker Image to Container Registry");
    assert.equal(steps[9].name, "Run Health Checks");
    assert.ok(steps.every((s) => s.status === "PENDING"));
  });

  test("executes pipeline through all 10 steps to SUCCESS for standard risk deployment", async () => {
    const result = await runner.executePipeline("QUEUED", [], { mode: "local" });

    assert.equal(result.status, "SUCCESS");
    assert.equal(result.pipelineSteps.length, 10);
    assert.ok(result.pipelineSteps.every((s) => s.status === "PASSED"));
    assert.ok(result.riskScore < 70);
  });

  test("pauses pipeline at APPROVAL_REQUIRED when high risk score is detected", async () => {
    const result = await runner.executePipeline("QUEUED", [], { mode: "local", simulateHighRisk: true });

    assert.equal(result.status, "APPROVAL_REQUIRED");
    assert.equal(result.riskScore, 85);
    assert.equal(result.pipelineSteps[4].status, "PASSED"); // Step 5 Build Application
    assert.equal(result.pipelineSteps[5].status, "PENDING"); // Step 6 Build Docker Image
  });

  test("honors the ML policy action and preserves its risk percentage", async () => {
    const medium = await runner.executePipeline("QUEUED", [], {
      mode: "local",
      policyRecommendation: "MANUAL_APPROVAL",
      mlRiskPercentage: 58,
    });
    assert.equal(medium.status, "APPROVAL_REQUIRED");
    assert.equal(medium.riskScore, 58);

    const high = await runner.executePipeline("QUEUED", [], {
      mode: "local",
      policyRecommendation: "BLOCK_DEPLOYMENT",
      mlRiskPercentage: 84,
    });
    assert.equal(high.status, "APPROVAL_REQUIRED");
    assert.equal(high.riskScore, 84);
  });

  test("resumes paused pipeline from APPROVAL_REQUIRED to SUCCESS after approval", async () => {
    const paused = await runner.executePipeline("QUEUED", [], { mode: "local", simulateHighRisk: true });
    assert.equal(paused.status, "APPROVAL_REQUIRED");

    const resumed = await runner.executePipeline("APPROVAL_REQUIRED", paused.pipelineSteps, {
      mode: "local",
      policyRecommendation: "BLOCK_DEPLOYMENT",
      mlRiskPercentage: paused.riskScore,
    });
    assert.equal(resumed.status, "SUCCESS");
    assert.equal(resumed.riskScore, paused.riskScore);
    assert.ok(resumed.pipelineSteps.every((s) => s.status === "PASSED"));
  });

  test("throws 501 when attempting production mode without credentials", async () => {
    await assert.rejects(
      async () => {
        await runner.executePipeline("QUEUED", [], { mode: "production" });
      },
      (err: any) => err.code === "PRODUCTION_DEPLOYMENT_NOT_CONFIGURED" && err.statusCode === 501,
    );
  });
});

