# ML Service (`apps/ml-service`)

Python FastAPI scaffold for deployment risk scoring.

## Setup

```bash
cd apps/ml-service
py -3 -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
# python3 -m venv .venv && source .venv/bin/activate

pip install -r requirements.txt
```

## Run

```bash
# from apps/ml-service with venv active
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# or from repo root (Windows)
npm run dev:ml
```

Health: http://localhost:8000/health

Inference and training logic will be added in Phase 05.
