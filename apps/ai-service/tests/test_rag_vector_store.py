"""
Tests for RAG vector store and service with a fake in-memory ChromaDB.

These tests use chromadb.EphemeralClient() so they run with zero I/O,
no persistent files, and no OpenAI API calls.
"""

from __future__ import annotations

import tempfile
from types import SimpleNamespace
from typing import Any, List
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.schemas.rag import (
    DeleteIndexRequest,
    IndexableFile,
    IndexRepositoryRequest,
    RetrieveChunksRequest,
)
from app.services.rag_document_processor import DocumentChunk, chunk_file
from app.services.rag_service import RagService
from app.services.rag_vector_store import RagVectorStore, _collection_name, _sanitise_project_id


# ---------------------------------------------------------------------------
# Helpers — fake embedding function (no OpenAI required)
# ---------------------------------------------------------------------------

class _FakeEmbeddingFunction:
    """Returns fixed-dimension unit vectors — compatible with ChromaDB 1.x EmbeddingFunction protocol."""

    def name(self) -> str:
        return "fake-test-ef"

    def __call__(self, input: List[str]) -> List[List[float]]:  # noqa: A002
        return [[1.0] + [0.0] * 9 for _ in input]

    def embed_query(self, input: List[str]) -> List[List[float]]:  # noqa: A002
        return self.__call__(input)


def _ephemeral_store() -> RagVectorStore:
    """Return a RagVectorStore backed by an in-memory ChromaDB (EphemeralClient)."""
    import chromadb  # type: ignore[import]

    store = RagVectorStore.__new__(RagVectorStore)
    store._persist_dir = None
    store._client = chromadb.EphemeralClient()
    store._fake_ef = _FakeEmbeddingFunction()
    return store


def _patch_ef(store: RagVectorStore) -> None:
    """Monkey-patch _build_openai_ef to return the fake function."""
    import app.services.rag_vector_store as _vs_mod
    _vs_mod._build_openai_ef = lambda settings=None: store._fake_ef  # type: ignore[attr-defined]


# ---------------------------------------------------------------------------
# _sanitise_project_id
# ---------------------------------------------------------------------------


class TestSanitiseProjectId:
    def test_simple_cuid(self):
        result = _sanitise_project_id("clxyz1234")
        assert result.isalnum() or "_" in result or "-" in result
        assert result[0].isalnum()
        assert result[-1].isalnum()

    def test_special_chars_replaced(self):
        result = _sanitise_project_id("proj:id/slash")
        assert ":" not in result
        assert "/" not in result

    def test_starts_with_non_alnum(self):
        result = _sanitise_project_id("-startsdash")
        assert result[0].isalnum()

    def test_long_id_truncated(self):
        result = _sanitise_project_id("a" * 100)
        assert len(result) <= 42  # prefix + 40 chars


class TestCollectionName:
    def test_prefix_applied(self):
        name = _collection_name("proj1")
        assert name.startswith("autoops_rag_")

    def test_name_valid_chars(self):
        name = _collection_name("proj:special/chars")
        assert all(c.isalnum() or c in "_-" for c in name)

def test_heartbeat_uses_configured_client() -> None:
    store = RagVectorStore.__new__(RagVectorStore)
    store._persist_dir = None
    store._client = MagicMock()

    store.heartbeat()

    store._client.heartbeat.assert_called_once_with()


def test_remote_chroma_settings_use_http_client(monkeypatch: pytest.MonkeyPatch) -> None:
    import chromadb  # type: ignore[import]
    import app.services.rag_vector_store as vector_store_module

    client = MagicMock()
    http_client = MagicMock(return_value=client)
    monkeypatch.setattr(chromadb, "HttpClient", http_client)
    monkeypatch.setattr(
        vector_store_module,
        "get_settings",
        lambda: SimpleNamespace(
            chroma_host="chroma",
            chroma_port=8000,
            chroma_persist_dir="./data/chroma",
        ),
    )

    store = RagVectorStore()

    assert store._get_client() is client
    http_client.assert_called_once_with(host="chroma", port=8000)


def test_vector_store_connection_error_is_not_reported_as_empty(
    store: RagVectorStore,
) -> None:
    store._client.get_collection = MagicMock(side_effect=RuntimeError("Chroma unavailable"))

    with pytest.raises(RuntimeError, match="Chroma unavailable"):
        store.get_index_status("project-1")


# ---------------------------------------------------------------------------
# RagVectorStore — add + query + delete
# ---------------------------------------------------------------------------


@pytest.fixture
def store(monkeypatch: pytest.MonkeyPatch) -> RagVectorStore:
    import chromadb.api.shared_system_client as ssc  # type: ignore[import]
    import app.services.rag_vector_store as _vs_mod

    ssc.SharedSystemClient.clear_system_cache()
    s = _ephemeral_store()
    monkeypatch.setattr(_vs_mod, "_build_openai_ef", lambda settings=None: s._fake_ef)
    yield s
    ssc.SharedSystemClient.clear_system_cache()


def _make_chunks(project_id: str, file_path: str, texts: List[str]) -> List[DocumentChunk]:
    file = IndexableFile(path=file_path, content="\n".join(texts), commit_hash="sha123")
    return chunk_file(project_id, "owner/repo", file, chunk_size=200, chunk_overlap=20)


@pytest.mark.asyncio
async def test_add_chunks_returns_count(store: RagVectorStore):
    chunks = _make_chunks("proj1", "app.py", ["def foo(): pass"] * 5)
    added = await store.add_chunks("proj1", chunks)
    assert added == len(chunks)


@pytest.mark.asyncio
async def test_add_empty_chunks_is_noop(store: RagVectorStore):
    added = await store.add_chunks("proj1", [])
    assert added == 0


@pytest.mark.asyncio
async def test_query_returns_chunks(store: RagVectorStore):
    chunks = _make_chunks("proj1", "deploy.yaml", ["apiVersion: apps/v1\nkind: Deployment\n"] * 10)
    await store.add_chunks("proj1", chunks)

    results = await store.query("proj1", "kubernetes deployment config", top_k=3)
    assert len(results) <= 3
    for r in results:
        assert r.file_path == "deploy.yaml"
        assert 0.0 <= r.score <= 1.0


@pytest.mark.asyncio
async def test_query_empty_index_returns_empty_list(store: RagVectorStore):
    results = await store.query("empty_proj", "anything")
    assert results == []


@pytest.mark.asyncio
async def test_project_isolation(store: RagVectorStore):
    """Chunks from project A must not appear in project B's query results."""
    chunks_a = _make_chunks("proj_A", "secret.py", ["VERY_SECRET_CONTENT_FOR_A_ONLY"] * 5)
    chunks_b = _make_chunks("proj_B", "public.py", ["PUBLIC_CONTENT_FOR_B"] * 5)
    await store.add_chunks("proj_A", chunks_a)
    await store.add_chunks("proj_B", chunks_b)

    # Query project B — must only get B's chunks
    results_b = await store.query("proj_B", "public content")
    for r in results_b:
        assert "SECRET" not in r.content
        assert r.metadata.get("project_id") == "proj_B"


@pytest.mark.asyncio
async def test_delete_project_index(store: RagVectorStore):
    chunks = _make_chunks("del_proj", "app.py", ["line\n"] * 20)
    await store.add_chunks("del_proj", chunks)

    deleted = await store.delete_project_index("del_proj")
    assert deleted > 0

    # After deletion, query should return empty
    results = await store.query("del_proj", "anything")
    assert results == []


@pytest.mark.asyncio
async def test_delete_nonexistent_index_returns_zero(store: RagVectorStore):
    deleted = await store.delete_project_index("nonexistent_proj")
    assert deleted == 0


@pytest.mark.asyncio
async def test_delete_file_chunks(store: RagVectorStore):
    chunks_a = _make_chunks("proj1", "fileA.py", ["important code\n"] * 15)
    chunks_b = _make_chunks("proj1", "fileB.py", ["other code\n"] * 15)
    await store.add_chunks("proj1", chunks_a)
    await store.add_chunks("proj1", chunks_b)

    deleted = await store.delete_file_chunks("proj1", "fileA.py")
    assert deleted > 0

    # fileA chunks should be gone; fileB remains
    results = await store.query("proj1", "other code")
    file_paths = {r.file_path for r in results}
    assert "fileB.py" in file_paths
    assert "fileA.py" not in file_paths


def test_get_index_status_empty(store: RagVectorStore):
    status = store.get_index_status("not_indexed_proj")
    assert status.status == "empty"
    assert status.total_chunks == 0


@pytest.mark.asyncio
async def test_get_index_status_ready(store: RagVectorStore):
    chunks = _make_chunks("status_proj", "app.py", ["code\n"] * 10)
    await store.add_chunks("status_proj", chunks)
    status = store.get_index_status("status_proj")
    assert status.status == "ready"
    assert status.total_chunks > 0
    assert "app.py" in status.indexed_files


# ---------------------------------------------------------------------------
# RagService — integration tests with mocked vector store
# ---------------------------------------------------------------------------


@pytest.fixture
def mock_store() -> MagicMock:
    store = MagicMock(spec=RagVectorStore)
    store.get_index_status = MagicMock(
        return_value=MagicMock(total_chunks=10, status="ready")
    )
    store.add_chunks = AsyncMock(return_value=5)
    store.query = AsyncMock(return_value=[])
    store.delete_project_index = AsyncMock(return_value=5)
    return store


@pytest.fixture
def svc(mock_store: MagicMock) -> RagService:
    return RagService(vector_store=mock_store)


@pytest.mark.asyncio
async def test_service_index_calls_store(svc: RagService, mock_store: MagicMock):
    req = IndexRepositoryRequest(
        project_id="p1",
        repository_url="https://github.com/owner/repo",
        files=[IndexableFile(path="README.md", content="# Hello\n")],
    )
    resp = await svc.index_repository(req)
    assert resp.success
    assert resp.project_id == "p1"
    mock_store.add_chunks.assert_called_once()


@pytest.mark.asyncio
async def test_service_index_force_reindex_deletes_first(svc: RagService, mock_store: MagicMock):
    req = IndexRepositoryRequest(
        project_id="p1",
        repository_url="https://github.com/owner/repo",
        files=[IndexableFile(path="app.py", content="x=1\n")],
        force_reindex=True,
    )
    await svc.index_repository(req)
    mock_store.delete_project_index.assert_called_once_with("p1")


@pytest.mark.asyncio
async def test_service_index_all_filtered_no_store_call(svc: RagService, mock_store: MagicMock):
    req = IndexRepositoryRequest(
        project_id="p1",
        repository_url="https://github.com/owner/repo",
        files=[IndexableFile(path="node_modules/pkg.js", content="x")],  # would be filtered
    )
    # node_modules is blocked by the FILTER — but schema-level validation won't catch it.
    # process_files should filter it and return 0 chunks → add_chunks not called.
    resp = await svc.index_repository(req)
    assert resp.total_chunks_indexed == 0
    mock_store.add_chunks.assert_not_called()


@pytest.mark.asyncio
async def test_service_retrieve_empty_index_returns_empty(svc: RagService, mock_store: MagicMock):
    mock_store.get_index_status = MagicMock(
        return_value=MagicMock(total_chunks=0, status="empty")
    )
    req = RetrieveChunksRequest(project_id="p1", query="anything")
    resp = await svc.retrieve_chunks(req)
    assert resp.index_status == "empty"
    assert resp.chunks == []
    mock_store.query.assert_not_called()


@pytest.mark.asyncio
async def test_service_delete_calls_store(svc: RagService, mock_store: MagicMock):
    resp = await svc.delete_index(DeleteIndexRequest(project_id="p1"))
    assert resp.success
    assert resp.deleted_chunks == 5
    mock_store.delete_project_index.assert_called_once_with("p1")


@pytest.mark.asyncio
async def test_service_index_all_secrets_skipped(svc: RagService, mock_store: MagicMock):
    """Secret files are caught by the schema-level validator before reaching the service."""
    with pytest.raises(Exception):  # Pydantic ValidationError
        IndexRepositoryRequest(
            project_id="p1",
            repository_url="https://github.com/owner/repo",
            files=[IndexableFile(path=".env", content="SECRET=abc")],
        )
