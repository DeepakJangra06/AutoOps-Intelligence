# ML Service (`apps/ml-service`)

FastAPI service that loads the configured deployment-risk model artifact and returns failure probability, policy classification, model version, input features, and estimator-provided feature information.

## Setup and run

```powershell
cd apps/ml-service
py -3 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Or run it from the repository root with `npm run dev:ml`.

## Prediction

`POST /predict-risk` accepts the ten raw deployment metrics: changed files, lines added/deleted, test failures and coverage, code complexity, affected modules, prior deployment failures, deployment frequency, and rollback count. The existing feature-engineering and training pipeline remains unchanged; the service applies its engineered features to the loaded model.

The response includes the ML failure probability and percentage, risk level, policy action, model version, raw input features, and engineered `relevant_features`. Feature `importance` is included only when exposed by the loaded estimator; it is not inferred by the LLM.

Risk bands and actions are configurable with `RISK_LOW_MAX` and `RISK_MEDIUM_MAX` (defaults `30` and `70`):

- Low (`0`–low max): `AUTOMATIC_DEPLOYMENT`
- Medium (low max + 1–medium max): `MANUAL_APPROVAL`
- High (medium max + 1–100): `BLOCK_DEPLOYMENT`

`GET /v1/model/info` returns active model metadata. `POST /train` preserves the existing candidate training/evaluation workflow. `GET /health` reports the loaded model version.

## Model evidence

Model metadata identifies the dataset type and evaluation metadata. The checked-in models were trained using synthetic data; those metrics are not production accuracy claims. The explainer receives prediction output and telemetry, but cannot alter the ML probability or policy action. Its hypotheses, test suggestions, and deployment precautions are returned separately from observed model evidence.

Run the ML tests with `py -3 -m pytest -q` from this directory.
