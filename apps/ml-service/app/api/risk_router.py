"""FastAPI routes for deployment risk prediction and model management."""

from __future__ import annotations

from typing import Any, Dict
from fastapi import APIRouter, status

from app.schemas.risk import RiskPredictionInput, RiskPredictionOutput
from app.services.predictor import predictor_service
from app.services.trainer import ModelTrainer

router = APIRouter(tags=["Risk Prediction"])


@router.post(
    "/predict-risk",
    response_model=RiskPredictionOutput,
    status_code=status.HTTP_200_OK,
    summary="Predict deployment failure risk score and recommendation",
)
def predict_risk(payload: RiskPredictionInput) -> RiskPredictionOutput:
    """Accepts deployment metrics and returns predicted risk score, level, recommendation, confidence, and model version."""
    return predictor_service.predict_risk(payload)


@router.post(
    "/train",
    status_code=status.HTTP_200_OK,
    summary="Train and compare candidate risk prediction models",
)
def train_model(version: str = "v1.0.0", n_samples: int = 1500) -> Dict[str, Any]:
    """Generates synthetic dataset, trains candidate algorithms (Logistic Regression, Random Forest, XGBoost),

    evaluates Accuracy, Precision, Recall, F1, and ROC-AUC, and persists best model version.
    """
    trainer = ModelTrainer()
    metadata = trainer.train_and_evaluate(model_version=version)
    predictor_service.load_model(version)
    return {
        "status": "success",
        "message": f"Model version {version} trained and loaded successfully.",
        "metadata": metadata,
    }


@router.get(
    "/v1/model/info",
    summary="Get active model metadata, version, and performance evaluation",
)
def get_model_info() -> Dict[str, Any]:
    """Returns active model version, best model algorithm, feature list, and evaluation metrics."""
    return {
        "status": "active",
        "model_version": predictor_service.version,
        "metadata": predictor_service.metadata,
    }
