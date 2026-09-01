"""Data and schema validation tests for ML Deployment Risk Prediction Service."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.risk import RiskPredictionInput

client = TestClient(app)


def test_valid_input_schema():
    """Verifies that all 10 features validate cleanly through Pydantic."""
    data = {
        "files_changed": 5,
        "lines_added": 120,
        "lines_deleted": 30,
        "test_failures": 0,
        "test_coverage": 88.5,
        "code_complexity": 14.0,
        "modules_affected": 2,
        "previous_deployment_failures": 0,
        "deployment_frequency": 12,
        "previous_rollback_count": 0,
    }
    validated = RiskPredictionInput(**data)
    assert validated.files_changed == 5
    assert validated.test_coverage == 88.5


def test_missing_required_feature_rejected():
    """Verifies that missing features result in HTTP 422 Unprocessable Entity."""
    incomplete_payload = {
        "files_changed": 5,
        "lines_added": 120,
        # missing test_coverage, lines_deleted, etc.
    }
    response = client.post("/predict-risk", json=incomplete_payload)
    assert response.status_code == 422


def test_negative_values_rejected():
    """Verifies that negative values for count/ratio features are rejected."""
    invalid_payload = {
        "files_changed": -10,  # Negative count
        "lines_added": 100,
        "lines_deleted": 20,
        "test_failures": 0,
        "test_coverage": 90.0,
        "code_complexity": 10.0,
        "modules_affected": 1,
        "previous_deployment_failures": 0,
        "deployment_frequency": 5,
        "previous_rollback_count": 0,
    }
    response = client.post("/predict-risk", json=invalid_payload)
    assert response.status_code in [400, 422]


def test_coverage_boundary_validation():
    """Verifies that coverage must be between 0.0 and 100.0."""
    invalid_coverage_payload = {
        "files_changed": 5,
        "lines_added": 100,
        "lines_deleted": 20,
        "test_failures": 0,
        "test_coverage": 150.0,  # Invalid: > 100%
        "code_complexity": 10.0,
        "modules_affected": 1,
        "previous_deployment_failures": 0,
        "deployment_frequency": 5,
        "previous_rollback_count": 0,
    }
    response = client.post("/predict-risk", json=invalid_coverage_payload)
    assert response.status_code in [400, 422]
