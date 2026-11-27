#!/usr/bin/env python
"""Run a held-out labeled dataset through an existing risk model and record measured metrics."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

import joblib
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "evaluation"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from common import (  # noqa: E402
    DATA_CLASSES,
    binary_classification_metrics,
    load_dataset,
    make_result,
    metric,
    write_result,
)
from app.features.engineering import extract_features_df  # noqa: E402


def evaluate_model(
    rows: list[dict[str, Any]],
    *,
    model_version: str,
    threshold: float = 0.5,
    models_dir: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any], str]:
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,100}", model_version) or ".." in model_version:
        raise ValueError("model_version must be a simple model artifact version.")
    if not 0 <= threshold <= 1:
        raise ValueError("threshold must be between zero and one.")
    model_root = models_dir or (Path(__file__).resolve().parents[1] / "models")
    version_dir = (model_root / model_version).resolve()
    if version_dir.parent != model_root.resolve():
        raise ValueError("Model version resolves outside the model artifacts directory.")
    model_file = version_dir / "model.joblib"
    metadata_file = version_dir / "metadata.json"
    if not model_file.is_file() or not metadata_file.is_file():
        raise FileNotFoundError(f"No trained model artifact exists for version {model_version}; training was not started.")

    metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
    if metadata.get("model_version") != model_version:
        raise ValueError("Model artifact metadata version does not match the requested version.")
    targets: list[int] = []
    feature_rows: list[dict[str, Any]] = []
    for index, row in enumerate(rows, start=1):
        target = row.get("actual_failure")
        features = row.get("features")
        if isinstance(target, bool) or target not in (0, 1):
            raise ValueError(f"Record {index} actual_failure must be 0 or 1.")
        if not isinstance(features, dict):
            raise ValueError(f"Record {index} features must be an object.")
        targets.append(int(target))
        feature_rows.append(features)

    model = joblib.load(model_file)
    scaler_file = version_dir / "scaler.joblib"
    if metadata.get("uses_scaled_features") and not scaler_file.is_file():
        raise FileNotFoundError(f"Scaler artifact is missing for model version {model_version}.")
    scaler = joblib.load(scaler_file) if scaler_file.is_file() else None
    feature_frame = extract_features_df(feature_rows)
    matrix = scaler.transform(feature_frame) if metadata.get("uses_scaled_features") and scaler is not None else feature_frame
    if not hasattr(model, "predict_proba"):
        raise ValueError("The selected model does not expose probability predictions required for ROC-AUC.")
    probabilities = np.asarray(model.predict_proba(matrix))
    classes = list(model.classes_)
    if 1 not in classes:
        raise ValueError("The selected model artifact has no positive failure class.")
    failure_probabilities = probabilities[:, classes.index(1)]
    predictions = (failure_probabilities >= threshold).astype(int)
    count = len(targets)
    values, matrix_counts = binary_classification_metrics(
        targets,
        predictions.tolist(),
        failure_probabilities.tolist(),
    )
    metrics = {name: metric(value, count) for name, value in values.items()}
    details = {
        "confusion_matrix": {
            "labels": ["actual_success", "actual_failure"],
            "predicted_labels": ["predicted_success", "predicted_failure"],
            "counts": matrix_counts,
        }
    }
    model_name = str(metadata.get("best_model_name", type(model).__name__))
    return metrics, details, model_name


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--data-class", required=True, choices=sorted(DATA_CLASSES))
    parser.add_argument("--model-version", required=True)
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()

    rows, dataset = load_dataset(args.dataset, args.data_class)
    metrics, details, model_name = evaluate_model(
        rows,
        model_version=args.model_version,
        threshold=args.threshold,
    )
    result = make_result(
        component="ml-risk",
        dataset=dataset,
        metrics=metrics,
        configuration={
            "classification_threshold": args.threshold,
            "positive_class": 1,
            "scoring_version": 1,
        },
        model_versions={"risk_model": args.model_version, "estimator": model_name},
        details=details,
    )
    path = write_result(result, args.output_dir)
    print(json.dumps({"result_file": str(path), "run_id": result["run_id"], "metrics": metrics, **details}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
