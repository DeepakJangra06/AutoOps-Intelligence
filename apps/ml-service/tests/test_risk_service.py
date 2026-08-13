"""Automated unit test suite for ML Deployment Risk Prediction Service."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.risk import RiskPredictionInput, RiskPredictionOutput
from app.services.predictor import predictor_service
from app.services.synthetic_data import generate_synthetic_dataset
from app.services.trainer import ModelTrainer

client = TestClient(app)


def test_synthetic_data_generator():
    df = generate_synthetic_dataset(n_samples=100)
    assert len(df) == 100
    assert "target_failure" in df.columns
    assert "dataset_type" in df.columns
    assert (df["dataset_type"] == "SYNTHETIC").all()


def test_model_trainer():
    trainer = ModelTrainer()
    metadata = trainer.train_and_evaluate(model_version="v_test_1", random_state=42)

    assert metadata["model_version"] == "v_test_1"
    assert metadata["dataset_type"] == "SYNTHETIC"
    assert "disclaimer" in metadata
    assert metadata["winning_metrics"]["roc_auc"] > 0.5
    assert len(metadata["all_model_evaluations"]) >= 3


def test_predict_risk_low_risk_payload():
    payload = {
        "files_changed": 1,
        "lines_added": 10,
        "lines_deleted": 2,
        "test_failures": 0,
        "test_coverage": 95.0,
        "code_complexity": 3.0,
        "modules_affected": 1,
        "previous_deployment_failures": 0,
        "deployment_frequency": 20,
        "previous_rollback_count": 0,
    }

    response = client.post("/predict-risk", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert 0.0 <= data["risk_score"] <= 1.0
    assert 0 <= data["risk_percentage"] <= 100
    assert data["risk_level"] in ["LOW", "MEDIUM", "HIGH"]
    assert data["recommendation"] in ["AUTOMATIC_DEPLOYMENT", "MANUAL_APPROVAL", "BLOCK_DEPLOYMENT"]
    assert 0.5 <= data["confidence"] <= 1.0
    assert "model_version" in data


def test_predict_risk_high_risk_payload():
    payload = {
        "files_changed": 45,
        "lines_added": 2500,
        "lines_deleted": 1200,
        "test_failures": 8,
        "test_coverage": 25.0,
        "code_complexity": 85.0,
        "modules_affected": 9,
        "previous_deployment_failures": 6,
        "deployment_frequency": 2,
        "previous_rollback_count": 4,
    }

    response = client.post("/predict-risk", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["risk_percentage"] >= 70
    assert data["risk_level"] == "HIGH"
    assert data["recommendation"] == "BLOCK_DEPLOYMENT"


def test_model_info_endpoint():
    response = client.get("/v1/model/info")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "active"
    assert "model_version" in data
    assert "metadata" in data
    assert data["metadata"]["dataset_type"] == "SYNTHETIC"


def test_train_endpoint():
    response = client.post("/train?version=v1.0.1&n_samples=500")
    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "success"
    assert data["metadata"]["model_version"] == "v1.0.1"
