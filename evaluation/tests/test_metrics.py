from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from evaluation.common import (
    DATASETS_DIR,
    binary_classification_metrics,
    load_dataset,
    make_result,
    unique_versions,
    write_result,
)
from evaluation.run_evaluation import (
    evaluate_captured,
    evaluate_healing,
    evaluate_incidents,
    evaluate_infrastructure,
    evaluate_rag,
)


class EvaluationMetricTests(unittest.TestCase):
    def test_dataset_source_is_enforced_and_fingerprint_is_recorded(self) -> None:
        synthetic_dir = DATASETS_DIR / "synthetic"
        with tempfile.TemporaryDirectory(dir=synthetic_dir) as temporary_dir:
            path = Path(temporary_dir) / "one-case.jsonl"
            path.write_text(json.dumps({"record_id": "case-1"}) + "\n", encoding="utf-8")

            rows, metadata = load_dataset(path, "synthetic")

            self.assertEqual(len(rows), 1)
            self.assertEqual(metadata["data_class"], "synthetic")
            self.assertEqual(len(metadata["sha256"]), 64)
            with self.assertRaisesRegex(ValueError, "must be stored under"):
                load_dataset(path, "real")

    def test_a_run_cannot_mix_model_versions(self) -> None:
        with self.assertRaisesRegex(ValueError, "mixes model versions"):
            unique_versions([
                {"model_versions": {"answer": "model-a"}},
                {"model_versions": {"answer": "model-b"}},
            ])

    def test_binary_classification_metrics_include_ties_and_confusion_matrix(self) -> None:
        metrics, matrix = binary_classification_metrics(
            [0, 0, 1, 1],
            [0, 1, 1, 0],
            [0.1, 0.8, 0.8, 0.2],
        )

        self.assertEqual(metrics["accuracy"], 0.5)
        self.assertEqual(metrics["precision"], 0.5)
        self.assertEqual(metrics["recall"], 0.5)
        self.assertEqual(metrics["f1_score"], 0.5)
        self.assertEqual(metrics["roc_auc"], 0.625)
        self.assertEqual(matrix, [[1, 1], [1, 1]])

    def test_one_class_binary_dataset_does_not_invent_roc_auc(self) -> None:
        metrics, _ = binary_classification_metrics([0, 0], [0, 1], [0.1, 0.8])

        self.assertIsNone(metrics["roc_auc"])

    def test_result_writer_persists_aggregates_without_dataset_rows(self) -> None:
        with tempfile.TemporaryDirectory() as output_dir:
            result = make_result(
                component="rag",
                dataset={
                    "name": "captured.jsonl",
                    "data_class": "synthetic",
                    "sha256": "a" * 64,
                    "record_count": 1,
                },
                metrics={"precision_at_1": {"value": 1.0, "sample_count": 1, "unit": "ratio"}},
                configuration={"scoring_version": 1},
                model_versions={"answer": "test-version"},
                details={},
            )

            path = write_result(result, output_dir)
            saved = json.loads(path.read_text(encoding="utf-8"))

            self.assertEqual(saved["run_id"], result["run_id"])
            self.assertNotIn("records", saved)
            self.assertEqual(saved["metrics"]["precision_at_1"]["value"], 1.0)

    def test_rag_metrics_use_retrieved_files_and_explicit_human_labels(self) -> None:
        rows = [
            {
                "retrieved_files": ["src/a.py", "docs/b.md"],
                "relevant_files": ["src/a.py", "src/c.py"],
                "cited_files": ["src/a.py", "docs/b.md"],
                "supported_citation_files": ["src/a.py"],
                "context_relevance": 0.8,
                "answer_faithfulness": 1.0,
            }
        ]

        metrics, _ = evaluate_rag(rows, [2])

        self.assertEqual(metrics["precision_at_2"]["value"], 0.5)
        self.assertEqual(metrics["recall_at_2"]["value"], 0.5)
        self.assertEqual(metrics["context_relevance"]["value"], 0.8)
        self.assertEqual(metrics["citation_file_correctness"]["value"], 0.5)

    def test_missing_rag_annotations_are_not_reported_as_zero(self) -> None:
        metrics, _ = evaluate_rag(
            [{
                "retrieved_files": [],
                "relevant_files": [],
                "cited_files": [],
                "supported_citation_files": [],
            }],
            [3],
        )

        self.assertIsNone(metrics["context_relevance"]["value"])
        self.assertIsNone(metrics["answer_faithfulness"]["value"])
        self.assertIsNone(metrics["citation_file_correctness"]["value"])

    def test_incident_metrics_measure_label_and_evaluator_agreement(self) -> None:
        metrics, _ = evaluate_incidents([{
            "predicted_root_cause_ids": ["db-timeout", "cache"],
            "expected_root_cause_ids": ["db-timeout"],
            "cited_evidence_ids": ["log-1", "metric-1"],
            "relevant_evidence_ids": ["log-1"],
            "human_evaluator_rating": 4,
            "evaluator_id": "reviewer-a",
            "claim_count": 5,
            "unsupported_claim_count": 1,
        }])

        self.assertAlmostEqual(metrics["root_cause_f1"]["value"], 2 / 3)
        self.assertEqual(metrics["evidence_relevance_precision"]["value"], 0.5)
        self.assertEqual(metrics["human_evaluator_rating"]["value"], 4)
        self.assertEqual(metrics["unsupported_claim_rate"]["value"], 0.2)

    def test_healing_rates_exclude_simulated_non_executions(self) -> None:
        metrics = evaluate_healing([
            {
                "action_executed": True,
                "outcome": "success",
                "action_necessary": True,
                "time_to_recovery_seconds": 30,
                "policy_violation_count": 0,
            },
            {
                "action_executed": False,
                "outcome": "not_executed",
                "action_necessary": False,
                "policy_violation_count": 1,
            },
        ])

        self.assertEqual(metrics["recovery_success_rate"]["value"], 1)
        self.assertEqual(metrics["mean_time_to_recovery_seconds"]["value"], 30)
        self.assertEqual(metrics["policy_violation_count"]["value"], 1)

    def test_infrastructure_metrics_require_observed_validator_and_review_data(self) -> None:
        metrics = evaluate_infrastructure([{
            "artifacts": [
                {"file_type": "yaml", "validation_success": True},
                {"file_type": "dockerfile", "validation_success": False},
            ],
            "required_configuration": ["healthcheck", "resources"],
            "present_configuration": ["healthcheck"],
            "manual_correction_required": True,
        }])

        self.assertEqual(metrics["yaml_validation_success"]["value"], 1)
        self.assertEqual(metrics["dockerfile_validation_success"]["value"], 0)
        self.assertEqual(metrics["configuration_completeness"]["value"], 0)
        self.assertEqual(metrics["manual_correction_rate"]["value"], 1)
        self.assertIsNone(evaluate_captured("rag", [], top_k=[1])[0]["context_relevance"]["value"])

    def test_missing_incident_claim_review_is_rejected_not_counted_as_supported(self) -> None:
        with self.assertRaisesRegex(ValueError, "claim_count"):
            evaluate_incidents([{
                "predicted_root_cause_ids": [],
                "expected_root_cause_ids": [],
                "cited_evidence_ids": [],
                "relevant_evidence_ids": [],
            }])


if __name__ == "__main__":
    unittest.main()
