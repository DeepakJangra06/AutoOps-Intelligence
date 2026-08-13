"""Pydantic schemas for Deployment Risk Prediction."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class RiskPredictionInput(BaseModel):
    """Input features required for deployment failure risk prediction."""

    files_changed: int = Field(..., ge=0, description="Total number of files modified in deployment")
    lines_added: int = Field(..., ge=0, description="Total lines of code added")
    lines_deleted: int = Field(..., ge=0, description="Total lines of code deleted")
    test_failures: int = Field(..., ge=0, description="Number of failing tests in test suite")
    test_coverage: float = Field(..., ge=0.0, le=100.0, description="Automated test coverage percentage (0.0 to 100.0)")
    code_complexity: float = Field(..., ge=0.0, description="McCabe cyclomatic complexity score")
    modules_affected: int = Field(..., ge=0, description="Number of distinct system modules modified")
    previous_deployment_failures: int = Field(..., ge=0, description="Historical deployment failure count for repository")
    deployment_frequency: int = Field(..., ge=0, description="Deployments completed per week")
    previous_rollback_count: int = Field(..., ge=0, description="Historical rollback count for repository")

    model_config = {
        "json_schema_extra": {
            "example": {
                "files_changed": 15,
                "lines_added": 340,
                "lines_deleted": 120,
                "test_failures": 2,
                "test_coverage": 68.5,
                "code_complexity": 22.4,
                "modules_affected": 4,
                "previous_deployment_failures": 1,
                "deployment_frequency": 5,
                "previous_rollback_count": 1,
            }
        }
    }


class RiskPredictionOutput(BaseModel):
    """Prediction output detailing risk score, percentage, classification, and recommendation."""

    risk_score: float = Field(..., ge=0.0, le=1.0, description="Predicted probability of deployment failure (0.0 to 1.0)")
    risk_percentage: int = Field(..., ge=0, le=100, description="Risk score converted to integer percentage (0 to 100)")
    risk_level: Literal["LOW", "MEDIUM", "HIGH"] = Field(..., description="Categorical risk classification level")
    recommendation: Literal["AUTOMATIC_DEPLOYMENT", "MANUAL_APPROVAL", "BLOCK_DEPLOYMENT"] = Field(
        ..., description="Actionable deployment workflow recommendation"
    )
    confidence: float = Field(..., ge=0.0, le=1.0, description="Model prediction confidence score")
    model_version: str = Field(..., description="Active version tag of trained prediction model")

    model_config = {
        "json_schema_extra": {
            "example": {
                "risk_score": 0.82,
                "risk_percentage": 82,
                "risk_level": "HIGH",
                "recommendation": "BLOCK_DEPLOYMENT",
                "confidence": 0.88,
                "model_version": "v1.0.0",
            }
        }
    }
