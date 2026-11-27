"""
Tests for RAG retrieval relevance and Copilot chat integration.

Uses an in-memory ChromaDB EphemeralClient paired with a deterministic
bag-of-words / cosine-normalized embedding function so semantic similarity
ranking is genuinely exercised without calling OpenAI.
"""

from __future__ import annotations

import math
import re
from typing import Dict, List

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.routes import ai as ai_routes
from app.schemas.rag import (
    IndexableFile,
    IndexRepositoryRequest,
    RetrieveChunksRequest,
)
from app.services.copilot_service import copilot_service
from app.services.rag_service import RagService
from app.services.rag_vector_store import RagVectorStore
from tests.conftest import FakeLLMService


# ---------------------------------------------------------------------------
# Deterministic bag-of-words embedding function for relevance testing
# ---------------------------------------------------------------------------

_VOCAB: List[str] = [
    "docker",
    "dockerfile",
    "container",
    "build",
    "node",
    "python",
    "fastapi",
    "uvicorn",
    "kubernetes",
    "deployment",
    "replicas",
    "pod",
    "ingress",
    "github",
    "workflow",
    "actions",
    "ci",
    "pytest",
    "postgres",
    "database",
    "redis",
    "port",
    "healthcheck",
    "readme",
    "architecture",
]


class _KeywordEmbeddingFunction:
    """Deterministic unit-normalized bag-of-words vector over _VOCAB."""

    def name(self) -> str:
        return "keyword-test-ef"

    def __call__(self, input: List[str]) -> List[List[float]]:  # noqa: A002
        vectors: List[List[float]] = []
        for text in input:
            tokens = re.findall(r"[a-z0-9]+", text.lower())
            vec = [float(tokens.count(term)) for term in _VOCAB]
            norm = math.sqrt(sum(v * v for v in vec))
            if norm == 0.0:
                # Small uniform fallback so ChromaDB cosine distance never divides by zero
                vec = [1.0 / math.sqrt(len(_VOCAB))] * len(_VOCAB)
            else:
                vec = [v / norm for v in vec]
            vectors.append(vec)
        return vectors

    def embed_query(self, input: List[str]) -> List[List[float]]:  # noqa: A002
        return self.__call__(input)


@pytest.fixture(autouse=True)
def _restore_ef_and_cache():
    import chromadb.api.shared_system_client as ssc  # type: ignore[import]
    import app.services.rag_vector_store as vs_mod

    orig = vs_mod._build_openai_ef
    yield
    vs_mod._build_openai_ef = orig
    ssc.SharedSystemClient.clear_system_cache()


def _build_ephemeral_rag_service(monkeypatch: pytest.MonkeyPatch | None = None) -> RagService:
    import chromadb  # type: ignore[import]
    import chromadb.api.shared_system_client as ssc  # type: ignore[import]
    import app.services.rag_vector_store as vs_mod

    ssc.SharedSystemClient.clear_system_cache()
    store = RagVectorStore.__new__(RagVectorStore)
    store._persist_dir = None
    store._client = chromadb.EphemeralClient()
    ef = _KeywordEmbeddingFunction()
    if monkeypatch is not None:
        monkeypatch.setattr(vs_mod, "_build_openai_ef", lambda settings=None: ef)
    else:
        vs_mod._build_openai_ef = lambda settings=None: ef  # type: ignore[assignment]
    return RagService(vector_store=store)


# ---------------------------------------------------------------------------
# Sample repository files
# ---------------------------------------------------------------------------

SAMPLE_REPO_FILES = [
    IndexableFile(
        path="Dockerfile",
        content=(
            "FROM python:3.12-slim\n"
            "WORKDIR /app\n"
            "COPY requirements.txt .\n"
            "RUN pip install --no-cache-dir -r requirements.txt\n"
            "EXPOSE 8001\n"
            "CMD [\"uvicorn\", \"app.main:app\", \"--host\", \"0.0.0.0\", \"--port\", \"8001\"]\n"
        ),
        commit_hash="deadbeef",
    ),
    IndexableFile(
        path="k8s/deployment.yaml",
        content=(
            "apiVersion: apps/v1\n"
            "kind: Deployment\n"
            "metadata:\n"
            "  name: autoops-api\n"
            "spec:\n"
            "  replicas: 3\n"
            "  template:\n"
            "    spec:\n"
            "      containers:\n"
            "        - name: api\n"
            "          ports:\n"
            "            - containerPort: 4000\n"
            "          livenessProbe:\n"
            "            httpGet:\n"
            "              path: /health\n"
        ),
        commit_hash="deadbeef",
    ),
    IndexableFile(
        path=".github/workflows/ci.yml",
        content=(
            "name: CI\n"
            "on: [push]\n"
            "jobs:\n"
            "  test:\n"
            "    runs-on: ubuntu-latest\n"
            "    steps:\n"
            "      - uses: actions/checkout@v4\n"
            "      - name: Run pytest\n"
            "        run: pytest -q\n"
        ),
        commit_hash="deadbeef",
    ),
    IndexableFile(
        path="README.md",
        content=(
            "# AutoOps Demo\n"
            "Architecture overview: uses FastAPI and Postgres database.\n"
        ),
        commit_hash="deadbeef",
    ),
]


# ---------------------------------------------------------------------------
# Retrieval relevance tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_retrieval_ranks_dockerfile_first_for_docker_query() -> None:
    svc = _build_ephemeral_rag_service()
    await svc.index_repository(
        IndexRepositoryRequest(
            project_id="rel_proj_1",
            repository_url="https://github.com/org/autoops-demo",
            commit_hash="deadbeef",
            files=SAMPLE_REPO_FILES,
        )
    )

    resp = await svc.retrieve_chunks(
        RetrieveChunksRequest(
            project_id="rel_proj_1",
            query="How does the Dockerfile build and run uvicorn in the container?",
            top_k=3,
        )
    )

    assert resp.index_status == "ready"
    assert resp.total_retrieved >= 1
    assert resp.chunks[0].file_path == "Dockerfile"
    assert "uvicorn" in resp.chunks[0].content
    assert resp.chunks[0].metadata["commit_hash"] == "deadbeef"
    assert resp.chunks[0].metadata["project_id"] == "rel_proj_1"


@pytest.mark.asyncio
async def test_retrieval_ranks_k8s_manifest_first_for_k8s_query() -> None:
    svc = _build_ephemeral_rag_service()
    await svc.index_repository(
        IndexRepositoryRequest(
            project_id="rel_proj_2",
            repository_url="https://github.com/org/autoops-demo",
            files=SAMPLE_REPO_FILES,
        )
    )

    resp = await svc.retrieve_chunks(
        RetrieveChunksRequest(
            project_id="rel_proj_2",
            query="How many kubernetes deployment replicas are configured?",
            top_k=3,
        )
    )

    assert resp.total_retrieved >= 1
    assert resp.chunks[0].file_path == "k8s/deployment.yaml"
    assert "replicas: 3" in resp.chunks[0].content


@pytest.mark.asyncio
async def test_retrieval_ranks_github_actions_first_for_ci_query() -> None:
    svc = _build_ephemeral_rag_service()
    await svc.index_repository(
        IndexRepositoryRequest(
            project_id="rel_proj_3",
            repository_url="https://github.com/org/autoops-demo",
            files=SAMPLE_REPO_FILES,
        )
    )

    resp = await svc.retrieve_chunks(
        RetrieveChunksRequest(
            project_id="rel_proj_3",
            query="What does the GitHub Actions workflow run for CI tests with pytest?",
            top_k=3,
        )
    )

    assert resp.total_retrieved >= 1
    assert resp.chunks[0].file_path == ".github/workflows/ci.yml"
    assert "pytest" in resp.chunks[0].content


@pytest.mark.asyncio
async def test_reindex_replaces_old_vectors_and_removed_files() -> None:
    svc = _build_ephemeral_rag_service()
    await svc.index_repository(
        IndexRepositoryRequest(
            project_id="reindex_proj",
            repository_url="https://github.com/org/repo",
            files=[
                IndexableFile(path="old_deploy.yaml", content="kind: Deployment\nreplicas: 1\n"),
                IndexableFile(path="README.md", content="# Old README\n"),
            ],
        )
    )

    # Force re-index without old_deploy.yaml
    await svc.index_repository(
        IndexRepositoryRequest(
            project_id="reindex_proj",
            repository_url="https://github.com/org/repo",
            files=[IndexableFile(path="README.md", content="# Updated README\n")],
            force_reindex=True,
        )
    )

    status = svc.get_index_status("reindex_proj")
    assert status.status.indexed_files == ["README.md"]

    resp = await svc.retrieve_chunks(
        RetrieveChunksRequest(project_id="reindex_proj", query="kubernetes deployment replicas")
    )
    assert all(c.file_path != "old_deploy.yaml" for c in resp.chunks)


@pytest.mark.asyncio
async def test_chat_endpoint_injects_rag_chunks_into_copilot_prompt(
    settings_with_key: Settings,
) -> None:
    """
    End-to-end verification:
      1. Index repo files into ephemeral ChromaDB.
      2. POST /api/ai/chat with projectId.
      3. Verify RAG_CONTEXT containing retrieved file paths and excerpts
         is passed to the LLM, and relevant_files preserves the cited RAG path.
    """
    import json

    rag_svc = _build_ephemeral_rag_service()
    await rag_svc.index_repository(
        IndexRepositoryRequest(
            project_id="proj_chat_rag",
            repository_url="https://github.com/org/autoops-demo",
            files=SAMPLE_REPO_FILES,
        )
    )

    fake_llm = FakeLLMService(
        settings_with_key,
        response_text=json.dumps(
            {
                "answer": "The container exposes port 8001 and runs uvicorn.",
                "relevant_files": ["Dockerfile"],
                "suggested_actions": ["Add a non-root USER instruction"],
                "warnings": [],
            }
        ),
    )

    original_rag = ai_routes.rag_service
    original_llm = copilot_service.llm
    ai_routes.rag_service = rag_svc
    copilot_service.llm = fake_llm

    try:
        app = create_app()
        with TestClient(
            app,
            headers={"X-AI-Service-Token": "test-ai-service-internal-token"},
        ) as client:
            r = client.post(
                "/api/ai/chat",
                json={
                    "projectId": "proj_chat_rag",
                    "userMessage": "How does the Dockerfile build and run uvicorn?",
                },
            )
        assert r.status_code == 200
        data = r.json()
        assert data["relevant_files"] == ["Dockerfile"]
        assert "8001" in data["answer"]

        # Verify RAG context was injected into the prompt sent to the LLM
        assert len(fake_llm.calls) == 1
        prompt_sent = fake_llm.calls[0]["user_prompt"]
        assert "RAG_CONTEXT" in prompt_sent
        assert "Dockerfile" in prompt_sent
        assert "uvicorn" in prompt_sent
    finally:
        ai_routes.rag_service = original_rag
        copilot_service.llm = original_llm
