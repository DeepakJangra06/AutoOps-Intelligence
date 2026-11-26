"""
Tests for RAG HTTP endpoints — wired via FastAPI TestClient without real ChromaDB or OpenAI.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

VALID_INDEX_BODY = {
    "projectId": "proj_test_123",
    "repositoryUrl": "https://github.com/owner/repo",
    "files": [
        {"path": "README.md", "content": "# Hello World\nThis is a test repo.\n"},
        {"path": "app.py", "content": "def main():\n    print('hello')\n"},
        {"path": ".env", "content": "SECRET=abc"},          # should be blocked at schema
    ],
}

VALID_INDEX_BODY_CLEAN = {
    "projectId": "proj_test_123",
    "repositoryUrl": "https://github.com/owner/repo",
    "files": [
        {"path": "README.md", "content": "# Hello World\nThis is a test repo.\n"},
        {"path": "app.py", "content": "def main():\n    print('hello')\n"},
    ],
}


# ---------------------------------------------------------------------------
# RAG route registration
# ---------------------------------------------------------------------------


def test_rag_routes_registered(client: TestClient):
    """All four RAG endpoints must exist in the app."""
    # GET status returns 200 for any project_id (even if empty)
    r = client.get("/api/rag/status/any_proj")
    assert r.status_code == 200

    data = r.json()
    assert data["project_id"] == "any_proj"
    assert data["status"]["status"] == "empty"


# ---------------------------------------------------------------------------
# GET /api/rag/status/{project_id}
# ---------------------------------------------------------------------------


def test_status_empty_project(client: TestClient):
    r = client.get("/api/rag/status/not_indexed")
    assert r.status_code == 200
    body = r.json()
    assert body["status"]["total_chunks"] == 0
    assert body["status"]["status"] == "empty"


# ---------------------------------------------------------------------------
# POST /api/rag/index — validation
# ---------------------------------------------------------------------------


def test_index_rejects_missing_project_id(client: TestClient):
    body = {
        "repositoryUrl": "https://github.com/owner/repo",
        "files": [{"path": "app.py", "content": "x=1"}],
    }
    r = client.post("/api/rag/index", json=body)
    assert r.status_code == 422


def test_index_rejects_invalid_url(client: TestClient):
    body = {
        "projectId": "p1",
        "repositoryUrl": "ftp://not-http.com",
        "files": [{"path": "app.py", "content": "x=1"}],
    }
    r = client.post("/api/rag/index", json=body)
    assert r.status_code == 422


def test_index_rejects_empty_files_list(client: TestClient):
    body = {
        "projectId": "p1",
        "repositoryUrl": "https://github.com/owner/repo",
        "files": [],
    }
    r = client.post("/api/rag/index", json=body)
    assert r.status_code == 422


def test_index_rejects_secret_file_in_payload(client: TestClient):
    """The schema-level validator on IndexableFile.path must reject .env files."""
    body = {
        "projectId": "p1",
        "repositoryUrl": "https://github.com/owner/repo",
        "files": [{"path": ".env", "content": "SECRET=abc"}],
    }
    r = client.post("/api/rag/index", json=body)
    assert r.status_code == 422
    err = r.json()
    assert "blocked" in str(err).lower() or "credential" in str(err).lower()


def test_index_requires_openai_key(client: TestClient):
    """
    When no OPENAI_API_KEY is set, indexing should fail with CONFIGURATION_ERROR
    at the embedding step (the actual vector store call).

    Here the ``client`` fixture uses ``settings_no_key``, so after filtering the
    files the vector store will raise ConfigurationError → 503.
    """
    r = client.post("/api/rag/index", json=VALID_INDEX_BODY_CLEAN)
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "CONFIGURATION_ERROR"


# ---------------------------------------------------------------------------
# DELETE /api/rag/index — safe even with no key (no embedding call needed)
# ---------------------------------------------------------------------------


def test_delete_index_safe_without_key(client: TestClient):
    """DELETE does not call the embedding API — should succeed even without a key."""
    r = client.request(
        "DELETE",
        "/api/rag/index",
        json={"projectId": "some_project"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is True
    assert body["deleted_chunks"] == 0  # nothing was indexed


# ---------------------------------------------------------------------------
# POST /api/rag/retrieve — empty index returns gracefully
# ---------------------------------------------------------------------------


def test_retrieve_empty_index_returns_gracefully(client: TestClient):
    """
    When no index exists for the project, retrieve must return 200 with
    index_status='empty' and chunks=[].
    """
    r = client.post(
        "/api/rag/retrieve",
        json={"projectId": "unindexed_proj", "query": "how do I deploy?"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["index_status"] == "empty"
    assert body["chunks"] == []
    assert body["total_retrieved"] == 0


def test_retrieve_rejects_blank_query(client: TestClient):
    r = client.post(
        "/api/rag/retrieve",
        json={"projectId": "p1", "query": ""},
    )
    assert r.status_code == 422


def test_retrieve_requires_project_id(client: TestClient):
    r = client.post("/api/rag/retrieve", json={"query": "deploy"})
    assert r.status_code == 422
