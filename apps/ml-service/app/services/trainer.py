"""Model Training, Comparison, and Versioning Pipeline."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from app.features.engineering import ALL_FEATURE_NAMES, extract_features_df
from app.services.synthetic_data import generate_synthetic_dataset


class ModelTrainer:
    """Trains, compares, evaluates, and versions deployment risk prediction models."""

    def __init__(self, models_dir: str | Path | None = None):
        if models_dir is None:
            self.models_dir = Path(__file__).resolve().parent.parent.parent / "models"
        else:
            self.models_dir = Path(models_dir)
        self.models_dir.mkdir(parents=True, exist_ok=True)

    def train_and_evaluate(
        self,
        df: pd.DataFrame | None = None,
        model_version: str = "v1.0.0",
        random_state: int = 42,
    ) -> Dict[str, Any]:
        """Trains Logistic Regression, Random Forest, and XGBoost/GradientBoosting models on dataset.

        Compares Accuracy, Precision, Recall, F1, and ROC-AUC.
        Saves winning model and metadata under models_dir.
        """
        if df is None:
            df = generate_synthetic_dataset(n_samples=1500, seed=random_state)

        y = df["target_failure"].values
        X_df = extract_features_df(df)

        X_train, X_test, y_train, y_test = train_test_split(
            X_df, y, test_size=0.25, random_state=random_state, stratify=y
        )

        scaler = StandardScaler()
        X_train_scaled = scaler.fit_transform(X_train)
        X_test_scaled = scaler.transform(X_test)

        candidate_models: Dict[str, Any] = {
            "LogisticRegression": LogisticRegression(max_iter=1000, random_state=random_state),
            "RandomForest": RandomForestClassifier(n_estimators=100, max_depth=8, random_state=random_state),
            "XGBoost": XGBClassifier(n_estimators=100, max_depth=5, learning_rate=0.08, eval_metric="logloss", random_state=random_state),
            "GradientBoosting": GradientBoostingClassifier(n_estimators=100, max_depth=4, learning_rate=0.08, random_state=random_state),
        }

        eval_results: Dict[str, Dict[str, float]] = {}
        fitted_pipelines: Dict[str, Tuple[Any, bool]] = {}

        best_model_name = ""
        best_auc = -1.0

        for name, model in candidate_models.items():
            # LogisticRegression requires scaled features; tree models use raw features
            use_scaled = name == "LogisticRegression"
            X_tr = X_train_scaled if use_scaled else X_train
            X_te = X_test_scaled if use_scaled else X_test

            model.fit(X_tr, y_train)

            y_pred = model.predict(X_te)
            y_proba = model.predict_proba(X_te)[:, 1]

            acc = float(accuracy_score(y_test, y_pred))
            prec = float(precision_score(y_test, y_pred, zero_division=0))
            rec = float(recall_score(y_test, y_pred, zero_division=0))
            f1 = float(f1_score(y_test, y_pred, zero_division=0))
            auc = float(roc_auc_score(y_test, y_proba))

            eval_results[name] = {
                "accuracy": round(acc, 4),
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1_score": round(f1, 4),
                "roc_auc": round(auc, 4),
            }
            fitted_pipelines[name] = (model, use_scaled)

            if auc > best_auc:
                best_auc = auc
                best_model_name = name

        winning_model, uses_scaled = fitted_pipelines[best_model_name]

        # Artifact directory for this model version
        version_dir = self.models_dir / model_version
        version_dir.mkdir(parents=True, exist_ok=True)

        model_path = version_dir / "model.joblib"
        scaler_path = version_dir / "scaler.joblib"
        metadata_path = version_dir / "metadata.json"

        joblib.dump(winning_model, model_path)
        joblib.dump(scaler, scaler_path)

        metadata = {
            "model_version": model_version,
            "best_model_name": best_model_name,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "uses_scaled_features": uses_scaled,
            "feature_names": ALL_FEATURE_NAMES,
            "dataset_type": "SYNTHETIC",
            "disclaimer": (
                "Synthetic dataset used for development and benchmarking. "
                "Performance metrics do not represent real-world production accuracy."
            ),
            "sample_count": len(df),
            "winning_metrics": eval_results[best_model_name],
            "all_model_evaluations": eval_results,
        }

        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)

        # Also update active model pointer metadata in base models_dir
        active_metadata_path = self.models_dir / "active_metadata.json"
        with open(active_metadata_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)

        return metadata


if __name__ == "__main__":
    trainer = ModelTrainer()
    res = trainer.train_and_evaluate()
    print("Training finished successfully!")
    print(f"Best model: {res['best_model_name']} with ROC-AUC {res['winning_metrics']['roc_auc']}")
