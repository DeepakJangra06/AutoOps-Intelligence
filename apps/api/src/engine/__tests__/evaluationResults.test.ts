import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { evaluationResultsService } from "../../services/evaluationResults.service.js";

const result = {
  schema_version: 1,
  run_id: "4634ae6c-cbe9-4ab1-82fb-1834260c1107",
  component: "ml-risk",
  evaluated_at: "2026-11-27T00:00:00Z",
  dataset: {
    name: "risk.jsonl",
    data_class: "real",
    sha256: "a".repeat(64),
    record_count: 12,
  },
  model_versions: { risk_model: "v1.0.0" },
  configuration: { classification_threshold: 0.5, raw_dataset_excerpt: "should not be served" },
  metrics: { accuracy: { value: 0.75, sample_count: 12, unit: "ratio" } },
  details: {
    confusion_matrix: {
      labels: ["actual_success", "actual_failure"],
      predicted_labels: ["predicted_success", "predicted_failure"],
      counts: [[7, 1], [2, 2]],
    },
    raw_cases: [{ secret: "must not be exposed" }],
  },
};

describe("Evaluation result contract", () => {
  test("retains measured aggregates and excludes case-level details", () => {
    const parsed = evaluationResultsService.parseEvaluationRun(result, "run.json");

    assert.equal(parsed.metrics.accuracy.value, 0.75);
    assert.deepEqual(parsed.details.confusion_matrix, result.details.confusion_matrix);
    assert.equal("raw_cases" in parsed.details, false);
    assert.equal("raw_dataset_excerpt" in parsed.configuration, false);
  });

  test("rejects malformed or fabricated-shaped result files", () => {
    assert.throws(
      () => evaluationResultsService.parseEvaluationRun({ ...result, dataset: { ...result.dataset, sha256: "invalid" } }, "bad.json"),
      /Invalid evaluation result metadata/,
    );
    assert.throws(
      () => evaluationResultsService.parseEvaluationRun({
        ...result,
        metrics: { accuracy: { value: Number.NaN, sample_count: 12, unit: "ratio" } },
      }, "bad-metric.json"),
      /Invalid metric/,
    );
    assert.throws(
      () => evaluationResultsService.parseEvaluationRun({
        ...result,
        metrics: { accuracy: { value: 1.1, sample_count: 12, unit: "ratio" } },
      }, "out-of-range.json"),
      /outside its valid unit range/,
    );
    assert.throws(
      () => evaluationResultsService.parseEvaluationRun({
        ...result,
        metrics: { injected_text: { value: 0.5, sample_count: 12, unit: "ratio" } },
      }, "unknown-metric.json"),
      /Unknown metric/,
    );
  });
});
