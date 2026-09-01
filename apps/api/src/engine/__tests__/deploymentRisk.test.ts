import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { MlServiceClient } from "../../integrations/mlService.client.js";
import { featureCollector } from "../../services/featureCollector.js";

describe("ML Service Integration & Graceful Downtime Fallback", () => {
  test("collects 10 deployment features for target repository", async () => {
    const features = await featureCollector.collectFeatures("prj_test_1", { simulateHighRisk: false });
    assert.equal(typeof features.files_changed, "number");
    assert.equal(typeof features.lines_added, "number");
    assert.equal(typeof features.lines_deleted, "number");
    assert.equal(typeof features.test_failures, "number");
    assert.equal(typeof features.test_coverage, "number");
    assert.equal(typeof features.code_complexity, "number");
    assert.equal(typeof features.modules_affected, "number");
    assert.equal(typeof features.previous_deployment_failures, "number");
    assert.equal(typeof features.deployment_frequency, "number");
    assert.equal(typeof features.previous_rollback_count, "number");
  });

  test("gracefully handles ML service downtime via rule-based fallback without crashing", async () => {
    // Unreachable URL to force connection error
    const offlineClient = new MlServiceClient("http://127.0.0.1:59999", 500);

    const features = {
      files_changed: 25,
      lines_added: 1200,
      lines_deleted: 600,
      test_failures: 3,
      test_coverage: 45.0,
      code_complexity: 65.0,
      modules_affected: 6,
      previous_deployment_failures: 2,
      deployment_frequency: 4,
      previous_rollback_count: 1,
    };

    const prediction = await offlineClient.predictRisk(features);

    assert.equal(prediction.is_fallback, true);
    assert.equal(prediction.model_version, "v1.0.0-fallback");
    assert.ok(prediction.risk_percentage >= 0 && prediction.risk_percentage <= 100);
    assert.ok(["LOW", "MEDIUM", "HIGH"].includes(prediction.risk_level));
    assert.ok(
      ["AUTOMATIC_DEPLOYMENT", "MANUAL_APPROVAL", "BLOCK_DEPLOYMENT"].includes(prediction.recommendation),
    );
    assert.ok(prediction.confidence >= 0.5 && prediction.confidence <= 1.0);
  });
});
