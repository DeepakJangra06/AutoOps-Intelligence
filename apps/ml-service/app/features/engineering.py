"""Feature engineering pipeline for deployment risk prediction model."""

from __future__ import annotations

from typing import Any
import numpy as np
import pandas as pd

RAW_FEATURE_NAMES = [
    "files_changed",
    "lines_added",
    "lines_deleted",
    "test_failures",
    "test_coverage",
    "code_complexity",
    "modules_affected",
    "previous_deployment_failures",
    "deployment_frequency",
    "previous_rollback_count",
]

ENGINEERED_FEATURE_NAMES = [
    "code_churn",
    "churn_per_file",
    "complexity_per_module",
    "test_uncovered_ratio",
    "failure_rate",
    "rollback_ratio",
    "test_failure_impact",
]

ALL_FEATURE_NAMES = RAW_FEATURE_NAMES + ENGINEERED_FEATURE_NAMES


def extract_features_df(data: dict[str, Any] | list[dict[str, Any]] | pd.DataFrame) -> pd.DataFrame:
    """Transforms raw feature inputs into engineered DataFrame ready for model input."""
    if isinstance(data, pd.DataFrame):
        df = data.copy()
    elif isinstance(data, dict):
        df = pd.DataFrame([data])
    else:
        df = pd.DataFrame(data)

    # Ensure all raw columns exist with appropriate numeric types
    for col in RAW_FEATURE_NAMES:
        if col not in df.columns:
            df[col] = 0
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

    # Engineered interaction features
    df["code_churn"] = df["lines_added"] + df["lines_deleted"]
    df["churn_per_file"] = df["code_churn"] / np.maximum(1, df["files_changed"])
    df["complexity_per_module"] = df["code_complexity"] / np.maximum(1, df["modules_affected"])
    df["test_uncovered_ratio"] = np.clip((100.0 - df["test_coverage"]) / 100.0, 0.0, 1.0)
    df["failure_rate"] = df["previous_deployment_failures"] / np.maximum(1, df["deployment_frequency"] + 1)
    df["rollback_ratio"] = df["previous_rollback_count"] / np.maximum(1, df["previous_deployment_failures"] + 1)
    df["test_failure_impact"] = df["test_failures"] * df["code_complexity"]

    return df[ALL_FEATURE_NAMES]
