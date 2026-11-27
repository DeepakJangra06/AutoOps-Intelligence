#!/usr/bin/env python
"""Evaluate captured component outputs; the ML component runs a specified local model."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evaluation.common import (
    COMPONENTS,
    DATA_CLASSES,
    load_dataset,
    make_result,
    metric,
    numeric_score,
    safe_component,
    unique_versions,
    write_result,
)


def _strings(row: dict[str, Any], field: str) -> list[str]:
    value = row.get(field)
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise ValueError(f"{field} must be a list of strings.")
    return value


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def evaluate_rag(
    rows: list[dict[str, Any]],
    top_k: list[int],
) -> tuple[dict[str, Any], dict[str, Any]]:
    metrics: dict[str, Any] = {}
    details: dict[str, Any] = {}
    for k in top_k:
        precisions: list[float] = []
        recalls: list[float] = []
        for row in rows:
            retrieved = _strings(row, "retrieved_files")
            relevant = set(_strings(row, "relevant_files"))
            top = retrieved[:k]
            precisions.append(len(set(top) & relevant) / k)
            if relevant:
                recalls.append(len(set(top) & relevant) / len(relevant))
        metrics[f"precision_at_{k}"] = metric(_mean(precisions), len(precisions))
        metrics[f"recall_at_{k}"] = metric(_mean(recalls), len(recalls))
    context_scores = [
        score
        for row in rows
        if (score := numeric_score(row.get("context_relevance"), "context_relevance")) is not None
    ]
    faithfulness_scores = [
        score
        for row in rows
        if (score := numeric_score(row.get("answer_faithfulness"), "answer_faithfulness")) is not None
    ]
    citation_total = citation_correct = 0
    for row in rows:
        cited = _strings(row, "cited_files")
        supported = set(_strings(row, "supported_citation_files"))
        citation_total += len(cited)
        citation_correct += sum(citation in supported for citation in cited)
    metrics["context_relevance"] = metric(_mean(context_scores), len(context_scores))
    metrics["answer_faithfulness"] = metric(_mean(faithfulness_scores), len(faithfulness_scores))
    metrics["citation_file_correctness"] = metric(
        citation_correct / citation_total if citation_total else None,
        citation_total,
    )
    details["citation_count"] = citation_total
    return metrics, details


def evaluate_incidents(rows: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    tp = fp = fn = evidence_relevant = evidence_cited = evidence_expected = 0
    human_scores: list[float] = []
    unsupported = claims = 0
    for row in rows:
        predicted = set(_strings(row, "predicted_root_cause_ids"))
        expected = set(_strings(row, "expected_root_cause_ids"))
        tp += len(predicted & expected)
        fp += len(predicted - expected)
        fn += len(expected - predicted)
        cited_evidence = set(_strings(row, "cited_evidence_ids"))
        expected_evidence = set(_strings(row, "relevant_evidence_ids"))
        evidence_relevant += len(cited_evidence & expected_evidence)
        evidence_cited += len(cited_evidence)
        evidence_expected += len(expected_evidence)
        rating = row.get("human_evaluator_rating")
        if rating is not None:
            human_scores.append(numeric_score(rating, "human_evaluator_rating", minimum=1, maximum=5) or 0)
            if not isinstance(row.get("evaluator_id"), str) or not row["evaluator_id"].strip():
                raise ValueError("evaluator_id is required when human_evaluator_rating is supplied.")
        row_claims = row.get("claim_count")
        row_unsupported = row.get("unsupported_claim_count")
        if isinstance(row_claims, bool) or not isinstance(row_claims, int) or row_claims < 0:
            raise ValueError("claim_count must be a non-negative integer on every record.")
        if (
            isinstance(row_unsupported, bool)
            or not isinstance(row_unsupported, int)
            or not 0 <= row_unsupported <= row_claims
        ):
            raise ValueError("unsupported_claim_count must be present and between zero and claim_count.")
        claims += row_claims
        unsupported += row_unsupported
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    f1 = 2 * precision * recall / (precision + recall) if precision is not None and recall is not None and precision + recall else (0.0 if precision is not None and recall is not None else None)
    metrics = {
        "root_cause_precision": metric(precision, tp + fp),
        "root_cause_recall": metric(recall, tp + fn),
        "root_cause_f1": metric(f1, tp + fp + fn),
        "evidence_relevance_precision": metric(
            evidence_relevant / evidence_cited if evidence_cited else None,
            evidence_cited,
        ),
        "evidence_relevance_recall": metric(
            evidence_relevant / evidence_expected if evidence_expected else None,
            evidence_expected,
        ),
        "human_evaluator_rating": metric(_mean(human_scores), len(human_scores), "rating_1_to_5"),
        "unsupported_claim_rate": metric(unsupported / claims if claims else None, claims),
    }
    return metrics, {"root_cause_confusion_counts": {"true_positive": tp, "false_positive": fp, "false_negative": fn}}


def evaluate_healing(rows: list[dict[str, Any]]) -> dict[str, Any]:
    executed = successes = failures = unnecessary = classified_actions = 0
    recovery_times: list[float] = []
    policy_violations = 0
    for row in rows:
        action_executed = row.get("action_executed")
        if not isinstance(action_executed, bool):
            raise ValueError("action_executed must be a boolean.")
        outcome = row.get("outcome")
        if outcome not in {"success", "failed", "not_executed"}:
            raise ValueError("outcome must be success, failed, or not_executed.")
        if action_executed != (outcome != "not_executed"):
            raise ValueError("action_executed must agree with the recorded outcome.")
        if action_executed:
            executed += 1
            successes += outcome == "success"
            failures += outcome == "failed"
            necessity = row.get("action_necessary")
            if necessity is not None and not isinstance(necessity, bool):
                raise ValueError("action_necessary must be a boolean when supplied.")
            if isinstance(necessity, bool):
                classified_actions += 1
                unnecessary += not necessity
        if row.get("time_to_recovery_seconds") is not None:
            seconds = row["time_to_recovery_seconds"]
            if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or seconds < 0:
                raise ValueError("time_to_recovery_seconds must be a non-negative number.")
            if action_executed and outcome == "success":
                recovery_times.append(float(seconds))
        violations = row.get("policy_violation_count")
        if isinstance(violations, bool) or not isinstance(violations, int) or violations < 0:
            raise ValueError("policy_violation_count must be a non-negative integer on every record.")
        policy_violations += violations
    return {
        "recovery_success_rate": metric(successes / executed if executed else None, executed),
        "mean_time_to_recovery_seconds": metric(_mean(recovery_times), len(recovery_times), "seconds"),
        "false_recovery_action_rate": metric(
            unnecessary / classified_actions if classified_actions else None,
            classified_actions,
        ),
        "failed_recovery_rate": metric(failures / executed if executed else None, executed),
        "policy_violation_count": metric(policy_violations, len(rows), "count"),
    }


def evaluate_infrastructure(rows: list[dict[str, Any]]) -> dict[str, Any]:
    yaml_files = dockerfiles = yaml_passed = docker_passed = 0
    complete = completeness_observed = manual_edits = manual_observed = 0
    for row in rows:
        artifacts = row.get("artifacts")
        if not isinstance(artifacts, list):
            raise ValueError("artifacts must be a list of generated artifact records.")
        for artifact in artifacts:
            if not isinstance(artifact, dict) or artifact.get("file_type") not in {"yaml", "dockerfile"}:
                raise ValueError("Each artifact must declare file_type as yaml or dockerfile.")
            if not isinstance(artifact.get("validation_success"), bool):
                raise ValueError("Each artifact must include the actual validator's validation_success boolean.")
            if artifact["file_type"] == "yaml":
                yaml_files += 1
                yaml_passed += artifact["validation_success"]
            else:
                dockerfiles += 1
                docker_passed += artifact["validation_success"]
        required = row.get("required_configuration")
        present = row.get("present_configuration")
        if required is not None or present is not None:
            if not isinstance(required, list) or not isinstance(present, list):
                raise ValueError("required_configuration and present_configuration must both be string lists.")
            if any(not isinstance(item, str) for item in required + present):
                raise ValueError("Configuration entries must be strings.")
            required_set = set(required)
            present_set = set(present)
            completeness_observed += 1
            complete += required_set <= present_set
        corrected = row.get("manual_correction_required")
        if corrected is not None:
            if not isinstance(corrected, bool):
                raise ValueError("manual_correction_required must be a boolean when supplied.")
            manual_observed += 1
            manual_edits += corrected
    return {
        "yaml_validation_success": metric(yaml_passed / yaml_files if yaml_files else None, yaml_files),
        "dockerfile_validation_success": metric(
            docker_passed / dockerfiles if dockerfiles else None,
            dockerfiles,
        ),
        "configuration_completeness": metric(
            complete / completeness_observed if completeness_observed else None,
            completeness_observed,
        ),
        "manual_correction_rate": metric(
            manual_edits / manual_observed if manual_observed else None,
            manual_observed,
        ),
    }


def evaluate_captured(
    component: str,
    rows: list[dict[str, Any]],
    *,
    top_k: list[int],
) -> tuple[dict[str, Any], dict[str, Any]]:
    if component == "rag":
        return evaluate_rag(rows, top_k)
    if component == "incident":
        return evaluate_incidents(rows)
    if component == "self-healing":
        return evaluate_healing(rows), {}
    if component == "infrastructure":
        return evaluate_infrastructure(rows), {}
    if component == "ml-risk":
        raise ValueError("Use apps/ml-service/scripts/evaluate_model.py for model-backed risk evaluation.")
    raise ValueError(f"Unsupported component: {component}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--component", required=True, choices=sorted(COMPONENTS - {"ml-risk"}))
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--data-class", required=True, choices=sorted(DATA_CLASSES))
    parser.add_argument("--top-k", default="1,3,5", help="Comma-separated retrieval cutoffs for RAG.")
    parser.add_argument("--model-versions", default="{}", help="JSON object of model/service versions.")
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()

    component = safe_component(args.component)
    rows, dataset = load_dataset(args.dataset, args.data_class)
    try:
        top_k = sorted({int(value) for value in args.top_k.split(",")})
    except ValueError as exc:
        raise SystemExit("--top-k must be a comma-separated list of positive integers.") from exc
    if not top_k or any(value < 1 or value > 20 for value in top_k):
        raise SystemExit("--top-k values must be between 1 and 20.")
    try:
        supplied_versions = json.loads(args.model_versions)
    except json.JSONDecodeError as exc:
        raise SystemExit("--model-versions must be a JSON object.") from exc
    if not isinstance(supplied_versions, dict) or any(
        not isinstance(key, str) or not isinstance(value, str)
        for key, value in supplied_versions.items()
    ):
        raise SystemExit("--model-versions must map strings to strings.")
    versions = unique_versions(rows, supplied_versions)
    if not versions:
        raise SystemExit("Record at least one actual model/service version in model_versions or --model-versions.")

    metrics, details = evaluate_captured(component, rows, top_k=top_k)
    config = {"scoring_version": 1}
    if component == "rag":
        config["retrieval_cutoffs"] = top_k
        config["human_annotations"] = ["context_relevance", "answer_faithfulness", "supported_citation_files"]
    if component == "incident":
        config["human_annotation_scale"] = "1_to_5"
    result = make_result(
        component=component,
        dataset=dataset,
        metrics=metrics,
        configuration=config,
        model_versions=versions,
        details=details,
    )
    path = write_result(result, args.output_dir)
    print(json.dumps({"result_file": str(path), "run_id": result["run_id"], "metrics": metrics}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
