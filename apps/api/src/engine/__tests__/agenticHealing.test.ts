import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { internalRecoveryExecutionSchema } from "../../validators/agenticHealing.validators.js";

describe("Agentic recovery API safety contracts", () => {
  test("accepts a structured allowlisted recovery operation", () => {
    const valid = internalRecoveryExecutionSchema.safeParse({
      run_id: "run-1",
      project_id: "project-1",
      action: {
        action: "SCALE_SERVICE",
        reason: "CPU saturation is observed.",
        target: "payments-api",
        desired_replicas: 4,
      },
      simulation_mode: true,
    });

    assert.equal(valid.success, true);
  });

  test("rejects arbitrary shell fields and incomplete scale operations", () => {
    const commandAttempt = internalRecoveryExecutionSchema.safeParse({
      run_id: "run-1",
      project_id: "project-1",
      action: {
        action: "RESTART_CONTAINER",
        reason: "Restart the affected service.",
        target: "payments-api",
        command: "kubectl delete pods",
      },
      simulation_mode: true,
    });
    const incompleteScale = internalRecoveryExecutionSchema.safeParse({
      run_id: "run-2",
      project_id: "project-1",
      action: {
        action: "SCALE_SERVICE",
        reason: "Scale service.",
        target: "payments-api",
      },
      simulation_mode: true,
    });

    assert.equal(commandAttempt.success, false);
    assert.equal(incompleteScale.success, false);
  });
});
