"""Synthetic Dataset Generator for Deployment Risk Prediction.

NOTICE: This dataset is synthetically generated for development, testing, and research prototyping.
Synthetic data does NOT represent real-world production distribution or actual production accuracy.
"""

from __future__ import annotations

import os
from pathlib import Path
import numpy as np
import pandas as pd

SYNTHETIC_DATASET_HEADER = """# SYNTHETIC DEPLOYMENT RISK DATASET
# NOTICE: Synthetically generated data for development, benchmarking, and research prototyping.
# Do NOT claim or infer real-world production accuracy from this dataset.
"""


def generate_synthetic_dataset(
    n_samples: int = 1500,
    seed: int = 42,
    save_path: str | Path | None = None,
) -> pd.DataFrame:
    """Generates synthetic DevOps deployment dataset with realistic feature correlations and failure ground-truth."""
    rng = np.random.default_rng(seed)

    # 1. Generate base features with realistic statistical distributions
    files_changed = rng.negative_binomial(n=3, p=0.3, size=n_samples) + 1
    lines_added = files_changed * rng.integers(10, 150, size=n_samples) + rng.integers(0, 100, size=n_samples)
    lines_deleted = rng.integers(0, 80, size=n_samples) * files_changed

    # Test failures strongly influenced by code churn
    test_failure_lambda = np.clip((lines_added + lines_deleted) / 250.0, 0.1, 5.0)
    test_failures = rng.poisson(lam=test_failure_lambda)

    # Test coverage (%): skewed towards 60-95%, lower coverage correlated with higher complexity
    test_coverage = np.clip(rng.normal(loc=78.0, scale=14.0, size=n_samples), 10.0, 100.0)

    # Code complexity (McCabe score)
    code_complexity = np.clip(files_changed * rng.normal(loc=3.5, scale=1.5, size=n_samples) + rng.exponential(scale=4.0, size=n_samples), 1.0, 120.0)

    # Modules affected
    modules_affected = np.clip(rng.poisson(lam=np.maximum(1, files_changed // 3)) + 1, 1, 15)

    # Historical repository metrics
    deployment_frequency = rng.integers(1, 25, size=n_samples)  # deployments per week
    previous_deployment_failures = rng.poisson(lam=1.5, size=n_samples)
    previous_rollback_count = rng.binomial(n=previous_deployment_failures, p=0.6)

    # 2. Compute non-linear logit for target probability generation
    # Higher churn, test failures, complexity, modules, previous failures -> increase failure risk
    # Higher test coverage, deployment frequency -> decrease failure risk
    churn = lines_added + lines_deleted
    logit = (
        -2.5
        + 0.0035 * churn
        + 0.45 * test_failures
        - 0.035 * (test_coverage - 70.0)
        + 0.03 * code_complexity
        + 0.25 * modules_affected
        + 0.35 * previous_deployment_failures
        + 0.40 * previous_rollback_count
        - 0.04 * deployment_frequency
        + rng.normal(loc=0.0, scale=0.8, size=n_samples)
    )

    # Probability via sigmoid
    prob_failure = 1.0 / (1.0 + np.exp(-logit))

    # Binary outcome target
    is_failure = (rng.uniform(size=n_samples) < prob_failure).astype(int)

    df = pd.DataFrame(
        {
            "files_changed": files_changed,
            "lines_added": lines_added,
            "lines_deleted": lines_deleted,
            "test_failures": test_failures,
            "test_coverage": np.round(test_coverage, 2),
            "code_complexity": np.round(code_complexity, 2),
            "modules_affected": modules_affected,
            "previous_deployment_failures": previous_deployment_failures,
            "deployment_frequency": deployment_frequency,
            "previous_rollback_count": previous_rollback_count,
            "target_failure": is_failure,
            "dataset_type": "SYNTHETIC",
        }
    )

    if save_path:
        out_path = Path(save_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(SYNTHETIC_DATASET_HEADER)
            df.to_csv(f, index=False)

    return df


if __name__ == "__main__":
    default_dir = Path(__file__).resolve().parent.parent.parent / "data"
    out_file = default_dir / "synthetic_deployment_risk.csv"
    data = generate_synthetic_dataset(save_path=out_file)
    print(f"Generated synthetic dataset with {len(data)} rows at {out_file}")
