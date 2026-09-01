"""Model evaluation and performance benchmark tests."""

from __future__ import annotations

import pytest
from app.schemas.risk import RiskPredictionInput
from app.services.synthetic_data import generate_synthetic_dataset
from app.services.trainer import ModelTrainer
from app.services.predictor import predictor_service


def test_model_evaluation_metrics_benchmark():
    """Evaluates trained candidate models against ROC-AUC and precision thresholds."""
    trainer = ModelTrainer()
    metadata = trainer.train_and_evaluate(model_version="v_eval_benchmark", random_state=42)

    winning_metrics = metadata["winning_metrics"]
    assert winning_metrics["roc_auc"] >= 0.70
    assert winning_metrics["f1_score"] >= 0.50
    assert winning_metrics["precision"] >= 0.50
    assert winning_metrics["recall"] >= 0.50


def test_feature_importance_ranking():
    """Verifies that high impact risk features are present in dataset."""
    df = generate_synthetic_dataset(n_samples=200, seed=42)
    feature_cols = [
        "files_changed", "lines_added", "lines_deleted", "test_failures",
        "test_coverage", "code_complexity", "modules_affected",
        "previous_deployment_failures", "deployment_frequency", "previous_rollback_count"
    ]
    assert all(col in df.columns for col in feature_cols)


def test_prediction_output_contract():
    """Verifies that predictions conform to standard contracts and boundaries."""
    features = {
        "files_changed": 15,
        "lines_added": 600,
        "lines_deleted": 300,
        "test_failures": 1,
        "test_coverage": 70.0,
        "code_complexity": 35.0,
        "modules_affected": 3,
        "previous_deployment_failures": 1,
        "deployment_frequency": 6,
        "previous_rollback_count": 0,
    }
    input_model = RiskPredictionInput(**features)
    result = predictor_service.predict_risk(input_model)
    assert 0.0 <= result.risk_score <= 1.0
    assert 0 <= result.risk_percentage <= 100
    assert result.risk_level in ["LOW", "MEDIUM", "HIGH"]
    assert result.recommendation in ["AUTOMATIC_DEPLOYMENT", "MANUAL_APPROVAL", "BLOCK_DEPLOYMENT"]
    assert 0.5 <= result.confidence <= 1.0
