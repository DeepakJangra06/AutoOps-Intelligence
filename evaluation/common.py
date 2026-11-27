"""Shared, privacy-preserving dataset and result handling for evaluations."""

from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent
DATASETS_DIR = ROOT / "datasets"
RESULTS_DIR = ROOT / "results"
COMPONENTS = {"rag", "incident", "self-healing", "infrastructure", "ml-risk"}
DATA_CLASSES = {"synthetic", "real"}


def load_dataset(path: str | Path, data_class: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Load a labeled JSONL dataset from the matching source-class directory."""
    if data_class not in DATA_CLASSES:
        raise ValueError(f"data_class must be one of: {', '.join(sorted(DATA_CLASSES))}")

    dataset_path = Path(path).resolve()
    class_dir = (DATASETS_DIR / data_class).resolve()
    try:
        dataset_path.relative_to(class_dir)
    except ValueError as exc:
        raise ValueError(f"Dataset must be stored under evaluation/datasets/{data_class}/") from exc

    raw = dataset_path.read_bytes()
    rows: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for line_number, line in enumerate(raw.decode("utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON on line {line_number}: {exc.msg}") from exc
        if not isinstance(row, dict):
            raise ValueError(f"Line {line_number} must contain a JSON object.")
        record_id = row.get("record_id")
        if not isinstance(record_id, str) or not record_id.strip():
            raise ValueError(f"Line {line_number} must have a non-empty record_id.")
        if record_id in seen_ids:
            raise ValueError(f"Duplicate record_id on line {line_number}: {record_id}")
        seen_ids.add(record_id)
        rows.append(row)

    if not rows:
        raise ValueError("Evaluation dataset contains no records.")

    return rows, {
        "name": dataset_path.name,
        "data_class": data_class,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "record_count": len(rows),
    }


def make_result(
    *,
    component: str,
    dataset: dict[str, Any],
    metrics: dict[str, dict[str, Any]],
    configuration: dict[str, Any],
    model_versions: dict[str, str],
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if component not in COMPONENTS:
        raise ValueError(f"Unsupported component: {component}")
    return {
        "schema_version": 1,
        "run_id": str(uuid.uuid4()),
        "component": component,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": dataset,
        "model_versions": model_versions,
        "configuration": configuration,
        "metrics": metrics,
        "details": details or {},
    }


def write_result(result: dict[str, Any], output_dir: str | Path | None = None) -> Path:
    """Atomically persist an aggregate-only result; evaluation examples are never copied."""
    destination = Path(output_dir) if output_dir else RESULTS_DIR
    destination = destination / result["dataset"]["data_class"]
    destination.mkdir(parents=True, exist_ok=True)
    filename = f'{result["evaluated_at"][:10]}_{result["component"]}_{result["run_id"]}.json'
    target = destination / filename
    content = json.dumps(result, indent=2, sort_keys=True, allow_nan=False)

    descriptor, temporary_name = tempfile.mkstemp(prefix=".evaluation-", suffix=".tmp", dir=destination)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.write("\n")
        os.replace(temporary_name, target)
    except Exception:
        Path(temporary_name).unlink(missing_ok=True)
        raise
    return target


def metric(value: float | int | None, sample_count: int, unit: str = "ratio") -> dict[str, Any]:
    return {"value": value, "sample_count": sample_count, "unit": unit}


def numeric_score(value: Any, field: str, *, minimum: float = 0, maximum: float = 1) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field} must be a number between {minimum} and {maximum}.")
    score = float(value)
    if not minimum <= score <= maximum:
        raise ValueError(f"{field} must be between {minimum} and {maximum}.")
    return score


def unique_versions(rows: list[dict[str, Any]], supplied: dict[str, str] | None = None) -> dict[str, str]:
    versions = dict(supplied or {})
    if any(
        not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", key) or
        not isinstance(value, str) or not value
        for key, value in versions.items()
    ):
        raise ValueError("Supplied model versions must map non-empty strings to non-empty strings.")
    observed: dict[str, set[str]] = {}
    for row in rows:
        values = row.get("model_versions", {})
        if values is None:
            continue
        if not isinstance(values, dict):
            raise ValueError("model_versions must be an object when provided.")
        for key, value in values.items():
            if (
                not isinstance(key, str)
                or not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", key)
                or not isinstance(value, str)
                or not value
            ):
                raise ValueError("model_versions must map non-empty strings to non-empty strings.")
            observed.setdefault(key, set()).add(value)
    for key, values in observed.items():
        if len(values) != 1:
            raise ValueError(f"Dataset mixes model versions for {key}; split versions into separate evaluation runs.")
        observed_version = next(iter(values))
        if key in versions and versions[key] != observed_version:
            raise ValueError(f"Supplied model version for {key} does not match the dataset output.")
        versions[key] = observed_version
    if any(len(value) > 128 for value in versions.values()):
        raise ValueError("Model version identifiers must not exceed 128 characters.")
    return versions


def binary_classification_metrics(
    actual: list[int],
    predicted: list[int],
    probabilities: list[float],
) -> tuple[dict[str, float | None], list[list[int]]]:
    """Calculate binary metrics and AUC without changing or training the model."""
    if not actual or len(actual) != len(predicted) or len(actual) != len(probabilities):
        raise ValueError("Actual labels, predictions, and probabilities must have the same non-zero length.")
    if any(isinstance(value, bool) or value not in (0, 1) for value in actual + predicted):
        raise ValueError("Binary labels and predictions must contain only 0 or 1.")
    if any(not 0 <= score <= 1 for score in probabilities):
        raise ValueError("Predicted probabilities must be between zero and one.")

    true_negative = false_positive = false_negative = true_positive = 0
    for truth, prediction in zip(actual, predicted):
        if truth == 0 and prediction == 0:
            true_negative += 1
        elif truth == 0 and prediction == 1:
            false_positive += 1
        elif truth == 1 and prediction == 0:
            false_negative += 1
        else:
            true_positive += 1
    count = len(actual)
    precision = true_positive / (true_positive + false_positive) if true_positive + false_positive else 0.0
    recall = true_positive / (true_positive + false_negative) if true_positive + false_negative else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    positives = sum(actual)
    negatives = count - positives
    auc: float | None = None
    if positives and negatives:
        ordered = sorted(zip(probabilities, actual), key=lambda pair: pair[0])
        positive_rank_sum = 0.0
        position = 0
        while position < count:
            end = position + 1
            while end < count and ordered[end][0] == ordered[position][0]:
                end += 1
            average_rank = ((position + 1) + end) / 2
            positive_rank_sum += average_rank * sum(label for _, label in ordered[position:end])
            position = end
        auc = (positive_rank_sum - positives * (positives + 1) / 2) / (positives * negatives)

    return {
        "accuracy": (true_positive + true_negative) / count,
        "precision": precision,
        "recall": recall,
        "f1_score": f1,
        "roc_auc": auc,
    }, [[true_negative, false_positive], [false_negative, true_positive]]


def safe_component(value: str) -> str:
    component = value.strip().lower()
    if component not in COMPONENTS or not re.fullmatch(r"[a-z-]+", component):
        raise ValueError(f"component must be one of: {', '.join(sorted(COMPONENTS))}")
    return component
