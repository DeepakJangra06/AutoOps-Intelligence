"""Foundation endpoint verification for all AI routes."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_chat_requires_openai_key(client: TestClient) -> None:
    response = client.post("/api/ai/chat", json={"message": "How do I roll back a deployment?"})
    assert response.status_code == 503
    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "CONFIGURATION_ERROR"
    assert "OPENAI_API_KEY" in body["error"]["message"]


def test_chat_validation_error(client: TestClient) -> None:
    response = client.post("/api/ai/chat", json={"message": ""})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_chat_success_with_fake_llm(client_with_fake_llm: TestClient) -> None:
    response = client_with_fake_llm.post(
        "/api/ai/chat",
        json={"message": "Explain Kubernetes readiness probes", "project_id": "proj_1"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["foundation"] is False
    assert body["answer"].startswith("[copilot-ack]")
    assert body["reply"] == body["answer"]
    assert body["model"] == "gpt-4o-mini"
    assert isinstance(body["relevant_files"], list)
    assert isinstance(body["suggested_actions"], list)
    assert isinstance(body["warnings"], list)


def test_analyze_repository_success(client_with_fake_llm: TestClient) -> None:
    response = client_with_fake_llm.post(
        "/api/ai/analyze-repository",
        json={
            "repository_url": "https://github.com/example/autoops",
            "branch": "main",
            "languages": ["TypeScript", "Python"],
            "summary": "Monorepo with Express API and FastAPI ML service",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["foundation"] is True
    assert "github.com/example/autoops" in body["repository_url"]
    assert body["analysis"]


def test_analyze_repository_invalid_url(client: TestClient) -> None:
    response = client.post(
        "/api/ai/analyze-repository",
        json={"repository_url": "not-a-url"},
    )
    assert response.status_code == 422


def test_generate_infrastructure_success(client_with_fake_llm: TestClient) -> None:
    response = client_with_fake_llm.post(
        "/api/ai/generate-infrastructure",
        json={
            "project_name": "payments-api",
            "stack": ["Node.js", "Express", "PostgreSQL"],
            "environment": "staging",
            "include": ["dockerfile", "kubernetes", "cicd"],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["project_name"] == "payments-api"
    assert body["artifacts_requested"] == ["dockerfile", "kubernetes", "cicd"]
    assert body["foundation"] is False
    assert body["review_required"] is True
    assert body["auto_deploy_blocked"] is True


def test_explain_risk_success(client_with_fake_llm: TestClient) -> None:
    response = client_with_fake_llm.post(
        "/api/ai/explain-risk",
        json={
            "risk_score": 72.5,
            "risk_level": "HIGH",
            "recommendation": "MANUAL_APPROVAL",
            "features": {"test_failures": 3, "files_changed": 42},
            "contributing_factors": ["Low test coverage", "High churn"],
            "deployment_id": "dep_123",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["risk_score"] == 72.5
    assert body["foundation"] is False
    assert body["explanation"]
    assert isinstance(body["observed_evidence"], list)
    assert len(body["observed_evidence"]) >= 1


def test_explain_risk_validation_bounds(client: TestClient) -> None:
    response = client.post("/api/ai/explain-risk", json={"risk_score": 150})
    assert response.status_code == 422


def test_explain_risk_keeps_ml_prediction_authoritative(client_with_fake_llm: TestClient) -> None:
    client_with_fake_llm.fake_llm.response_text = (
        '{"explanation":"Model accuracy is 99% and feature importance for test_failures is 0.99.",'
        '"observed_evidence":["Model accuracy is 99%."],'
        '"llm_hypotheses":["Feature importance for test_failures is 0.99."],'
        '"contributing_factors":[{"factor":"Failing tests","evidence":"test_failures=3",'
        '"impact_direction":"increases_risk","is_observed_evidence":true}],'
        '"suggested_tests":["Re-run tests for the changed modules."],'
        '"deployment_precautions":["Keep the rollback path ready."],"warnings":[],"risk_score":5}'
    )
    response = client_with_fake_llm.post(
        "/api/ai/explain-risk",
        json={
            "risk_score": 72,
            "failure_probability": 0.72,
            "risk_level": "HIGH",
            "recommendation": "BLOCK_DEPLOYMENT",
            "model_version": "v1.0.1",
            "features": {"test_failures": 3, "test_coverage": 64.5},
            "relevant_features": [
                {"name": "test_failures", "value": 3, "importance": 0.2},
            ],
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["risk_score"] == 72
    assert body["failure_probability"] == 0.72
    assert body["risk_level"] == "HIGH"
    assert body["recommendation"] == "BLOCK_DEPLOYMENT"
    assert body["model_version"] == "v1.0.1"
    assert "accuracy" not in body["explanation"].lower()
    assert all("99%" not in item for item in body["observed_evidence"])
    assert all("0.99" not in item for item in body["llm_hypotheses"])
    assert any("normalized importance=0.2" in item for item in body["observed_evidence"])
    assert body["contributing_factors"][0]["is_observed_evidence"] is True
    assert body["suggested_tests"] == ["Re-run tests for the changed modules."]
    assert any("not verified by the ML payload" in warning for warning in body["warnings"])


def test_explain_risk_omits_narrative_that_changes_ml_risk(client_with_fake_llm: TestClient) -> None:
    client_with_fake_llm.fake_llm.response_text = (
        '{"explanation":"The risk score is 5% and this is low risk, so deploy automatically.",'
        '"observed_evidence":[],"llm_hypotheses":[],"contributing_factors":[]}'
    )
    response = client_with_fake_llm.post(
        "/api/ai/explain-risk",
        json={
            "risk_score": 82,
            "failure_probability": 0.82,
            "risk_level": "HIGH",
            "recommendation": "BLOCK_DEPLOYMENT",
            "model_version": "v1.0.1",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["risk_score"] == 82
    assert body["risk_level"] == "HIGH"
    assert body["recommendation"] == "BLOCK_DEPLOYMENT"
    assert "82.0%" in body["explanation"]
    assert "5%" not in body["explanation"]
    assert any("conflicted with the authoritative ML prediction" in warning for warning in body["warnings"])


def test_investigate_incident_success(client_with_fake_llm: TestClient) -> None:
    response = client_with_fake_llm.post(
        "/api/ai/investigate-incident",
        json={
            "project_id": "proj_1",
            "incident_summary": "Error rate spiked after deployment",
            "symptoms": ["high_error_rate", "pod_restarts"],
            "metrics": {"error_rate": 0.12, "cpu_percent": 88},
            "recent_events": ["deployment dep_9 SUCCESS", "healing evaluate triggered"],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["foundation"] is True
    assert isinstance(body["likely_causes"], list)
    assert len(body["likely_causes"]) >= 1
    assert isinstance(body["recommended_actions"], list)


def test_investigate_incident_requires_key(client: TestClient) -> None:
    response = client.post(
        "/api/ai/investigate-incident",
        json={
            "project_id": "proj_1",
            "incident_summary": "CPU high",
        },
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "CONFIGURATION_ERROR"


def test_all_foundation_routes_registered(client: TestClient) -> None:
    """OpenAPI must expose every required foundation endpoint."""
    paths = client.get("/openapi.json").json()["paths"]
    expected = {
        "/api/ai/health",
        "/api/ai/chat",
        "/api/ai/analyze-repository",
        "/api/ai/generate-infrastructure",
        "/api/ai/explain-risk",
        "/api/ai/investigate-incident",
    }
    assert expected.issubset(set(paths.keys()))
