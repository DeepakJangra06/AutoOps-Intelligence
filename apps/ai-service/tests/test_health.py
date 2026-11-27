"""Health endpoint tests."""

from fastapi.testclient import TestClient


def test_health_ok(client: TestClient, monkeypatch) -> None:
    from app.routes import health as health_routes

    monkeypatch.setattr(health_routes.rag_vector_store, "heartbeat", lambda: None)
    response = client.get("/api/ai/health")
    assert response.status_code == 200
    assert response.headers.get("X-Request-ID")
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "ai-service"
    assert body["openai_configured"] is False
    assert body["vector_store_status"] == "ok"
    assert "model" in body
    assert "timestamp" in body


def test_root_health_alias(client: TestClient, monkeypatch) -> None:
    from app.routes import health as health_routes

    monkeypatch.setattr(health_routes.rag_vector_store, "heartbeat", lambda: None)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "ai-service"


def test_business_routes_require_internal_token(settings_no_key) -> None:
    from app.main import create_app

    with TestClient(create_app()) as unauthenticated_client:
        ai_response = unauthenticated_client.post(
            "/api/ai/chat",
            json={"message": "check access"},
        )
        rag_response = unauthenticated_client.get("/api/rag/status/project-1")

    assert ai_response.status_code == 401
    assert rag_response.status_code == 401


def test_health_reports_vector_store_degradation(client: TestClient, monkeypatch) -> None:
    from app.routes import health as health_routes

    def fail_heartbeat() -> None:
        raise RuntimeError("Chroma is unreachable")

    monkeypatch.setattr(health_routes.rag_vector_store, "heartbeat", fail_heartbeat)

    response = client.get("/api/ai/health")

    assert response.status_code == 200
    assert response.json()["status"] == "degraded"
    assert response.json()["vector_store_status"] == "unavailable"
