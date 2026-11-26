"""Risk Prediction Service for Deployment Pipelines."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd

from app.features.engineering import extract_features_df
from app.schemas.risk import (
    PolicyThresholds,
    RelevantFeatureInfo,
    RiskPredictionInput,
    RiskPredictionOutput,
)
from app.services.policy import classify_risk, load_policy_thresholds
from app.services.trainer import ModelTrainer


class RiskPredictorService:
    """Loads active model artifact and predicts failure probabilities, risk levels, and recommendations."""

    def __init__(self, models_dir: str | Path | None = None, version: str = "v1.0.0"):
        if models_dir is None:
            self.models_dir = Path(__file__).resolve().parent.parent.parent / "models"
        else:
            self.models_dir = Path(models_dir)

        self.version = version
        self.model = None
        self.scaler = None
        self.metadata: Dict[str, Any] = {}
        self.load_model(version)

    def load_model(self, version: str = "v1.0.0") -> None:
        """Loads model and scaler artifacts for specified version or trains fallback model if missing."""
        version_dir = self.models_dir / version
        model_path = version_dir / "model.joblib"
        scaler_path = version_dir / "scaler.joblib"
        metadata_path = version_dir / "metadata.json"

        if not (model_path.exists() and metadata_path.exists()):
            # Fallback: train initial model if not present
            trainer = ModelTrainer(models_dir=self.models_dir)
            trainer.train_and_evaluate(model_version=version)

        self.model = joblib.load(model_path)
        self.scaler = joblib.load(scaler_path) if scaler_path.exists() else None

        with open(metadata_path, "r", encoding="utf-8") as f:
            self.metadata = json.load(f)

        self.version = self.metadata.get("model_version", version)

    def predict_risk(self, input_data: RiskPredictionInput) -> RiskPredictionOutput:
        """Predicts deployment risk score, percentage, risk level, recommendation, and confidence score."""
        raw_dict = input_data.model_dump()
        features_df = extract_features_df(raw_dict)

        uses_scaled = self.metadata.get("uses_scaled_features", False)
        if uses_scaled and self.scaler is not None:
            processed_input = self.scaler.transform(features_df)
        else:
            processed_input = features_df

        # Probabilities: [prob_success, prob_failure]
        if hasattr(self.model, "predict_proba"):
            probabilities = self.model.predict_proba(processed_input)[0]
            prob_failure = float(probabilities[1])
        else:
            prob_failure = float(self.model.predict(processed_input)[0])

        risk_score = round(float(np.clip(prob_failure, 0.0, 1.0)), 2)
        risk_percentage = int(round(risk_score * 100))

        low_max, medium_max = load_policy_thresholds()
        risk_level, recommendation = classify_risk(risk_percentage, low_max, medium_max)

        # Confidence: distance from uncertain 0.5 decision threshold normalized to 0.5 - 1.0 range
        confidence = round(0.5 + abs(risk_score - 0.5), 2)

        relevant_features = self._extract_relevant_features(features_df)

        return RiskPredictionOutput(
            failure_probability=risk_score,
            risk_score=risk_score,
            risk_percentage=risk_percentage,
            risk_level=risk_level,
            recommendation=recommendation,
            confidence=confidence,
            model_version=self.version,
            features=raw_dict,
            relevant_features=relevant_features,
            policy_thresholds=PolicyThresholds(low_max=low_max, medium_max=medium_max),
        )

    def _extract_relevant_features(self, features_df: pd.DataFrame) -> List[RelevantFeatureInfo]:
        """Return model input features with real estimator importances when the model exposes them.

        Importance is omitted (None) when the loaded estimator does not provide
        `feature_importances_` or `coef_`. Values are never invented.
        """
        engineered_columns = list(features_df.columns)
        row = features_df.iloc[0]

        importances_map: Dict[str, float] = {}
        raw_importances = None
        if hasattr(self.model, "feature_importances_"):
            raw_importances = np.asarray(self.model.feature_importances_, dtype=float)
        elif hasattr(self.model, "coef_"):
            coef = np.asarray(self.model.coef_, dtype=float)
            raw_importances = np.abs(coef[0] if coef.ndim > 1 else coef)

        if raw_importances is not None and len(raw_importances) == len(engineered_columns):
            total = float(np.sum(raw_importances))
            if total > 0:
                for col, val in zip(engineered_columns, raw_importances):
                    importances_map[col] = round(float(val / total), 4)

        items: List[RelevantFeatureInfo] = []
        for col in engineered_columns:
            items.append(
                RelevantFeatureInfo(
                    name=col,
                    value=round(float(row[col]), 6),
                    importance=importances_map.get(col),
                )
            )
        return items


predictor_service = RiskPredictorService()
