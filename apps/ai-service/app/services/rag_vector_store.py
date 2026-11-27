"""
RAG Vector Store — ChromaDB collection management with project-level isolation.

Each project gets its own isolated ChromaDB collection named:
    autoops_rag_{sanitised_project_id}

This guarantees that one user's repository vectors are NEVER accessible
to another user's queries — even if two users share the same ai-service instance.

The module uses ChromaDB's native Python client directly (no langchain-chroma)
to avoid the numpy/GCC build dependency chain on the target platform.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from app.core.config import get_settings
from app.core.exceptions import ConfigurationError
from app.core.logging import get_logger, log_extra
from app.schemas.rag import ChunkMetadata, IndexingStatus, RetrievedChunk  # noqa: F401
from app.services.rag_document_processor import DocumentChunk

logger = get_logger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

_COLLECTION_PREFIX = "autoops_rag_"
_EMBED_MODEL = "text-embedding-3-small"
_EMBED_DIMENSIONS = 1536


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _sanitise_project_id(project_id: str) -> str:
    """Convert an arbitrary project ID into a safe ChromaDB collection name component.

    ChromaDB rules: 3–63 chars, [a-zA-Z0-9_-], must start and end with alnum char.
    """
    safe = re.sub(r"[^a-zA-Z0-9_-]", "_", project_id)[:40]
    if not safe:
        safe = "p0"
    if not safe[0].isalnum():
        safe = "p" + safe
    if not safe[-1].isalnum():
        safe = safe + "0"
    return safe


def _collection_name(project_id: str) -> str:
    return f"{_COLLECTION_PREFIX}{_sanitise_project_id(project_id)}"


def _build_openai_ef(settings=None) -> Any:
    """
    Return a ChromaDB-compatible OpenAI embedding function.

    Raises ConfigurationError if the API key is absent or chromadb is missing.
    """
    if settings is None:
        settings = get_settings()
    if not settings.openai_configured:
        raise ConfigurationError(
            "OPENAI_API_KEY is required for RAG embedding. "
            "Set it in your .env file.",
            details={"required_env": "OPENAI_API_KEY", "feature": "rag"},
        )
    try:
        from chromadb.utils.embedding_functions import OpenAIEmbeddingFunction  # type: ignore[import]
    except ImportError as exc:
        raise ConfigurationError(
            "chromadb package is not installed. Run: pip install chromadb==0.6.3",
            details={"install_hint": "pip install chromadb==0.6.3"},
        ) from exc

    return OpenAIEmbeddingFunction(
        api_key=settings.openai_api_key,
        model_name=_EMBED_MODEL,
        dimensions=_EMBED_DIMENSIONS,
    )


# ---------------------------------------------------------------------------
# Vector store
# ---------------------------------------------------------------------------


class RagVectorStore:
    """
    Thread-safe wrapper around a local or remote ChromaDB client.

    Project isolation is enforced at two levels:
      1. Each project has its OWN collection (collection-level isolation).
      2. Every query carries a ``where={"project_id": {"$eq": project_id}}``
         filter (row-level isolation, defence-in-depth).
    """

    def __init__(self, persist_directory: Optional[str] = None) -> None:
        self._persist_dir = persist_directory  # resolved lazily so Settings can be mocked
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            settings = get_settings()
            try:
                import chromadb  # type: ignore[import]
                if settings.chroma_host.strip():
                    self._client = chromadb.HttpClient(
                        host=settings.chroma_host.strip(),
                        port=settings.chroma_port,
                    )
                    logger.info(
                        "chroma_http_client_initialised host=%s port=%d",
                        settings.chroma_host,
                        settings.chroma_port,
                    )
                else:
                    if self._persist_dir is None:
                        self._persist_dir = settings.chroma_persist_dir
                    self._client = chromadb.PersistentClient(path=self._persist_dir)
                    logger.info("chroma_client_initialised path=%s", self._persist_dir)
            except ImportError as exc:
                raise ConfigurationError(
                    "chromadb is not installed. Install apps/ai-service/requirements.txt.",
                    details={"install_hint": "pip install -r requirements.txt"},
                ) from exc
        return self._client

    def heartbeat(self) -> None:
        """Raise when the configured ChromaDB instance cannot be reached."""
        self._get_client().heartbeat()

    def _get_or_create_collection(self, project_id: str, settings=None) -> Any:
        client = self._get_client()
        name = _collection_name(project_id)
        ef = _build_openai_ef(settings)
        return client.get_or_create_collection(
            name=name,
            embedding_function=ef,
            metadata={"hnsw:space": "cosine"},
        )

    def _get_collection_raw(self, project_id: str) -> Any | None:
        """Get a collection without an embedding function (for read/delete ops)."""
        try:
            from chromadb.errors import NotFoundError  # type: ignore[import]
        except ImportError as exc:
            raise ConfigurationError(
                "chromadb is not installed. Install apps/ai-service/requirements.txt.",
                details={"install_hint": "pip install -r requirements.txt"},
            ) from exc

        try:
            return self._get_client().get_collection(_collection_name(project_id))
        except NotFoundError:
            return None

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def add_chunks(
        self,
        project_id: str,
        chunks: List[DocumentChunk],
        batch_size: int = 50,
        settings=None,
    ) -> int:
        """Upsert chunks into the project's ChromaDB collection. Returns chunks added."""
        if not chunks:
            return 0

        collection = self._get_or_create_collection(project_id, settings)
        total_added = 0
        num_batches = (len(chunks) + batch_size - 1) // batch_size

        for b, batch_start in enumerate(range(0, len(chunks), batch_size)):
            batch = chunks[batch_start: batch_start + batch_size]
            try:
                collection.upsert(
                    ids=[c.chunk_id for c in batch],
                    documents=[c.content for c in batch],
                    metadatas=[c.metadata.model_dump() for c in batch],
                )
                total_added += len(batch)
                logger.info(
                    "rag_batch_upserted project_id=%s batch=%d/%d size=%d",
                    project_id,
                    b + 1,
                    num_batches,
                    len(batch),
                )
            except Exception as exc:  # noqa: BLE001
                logger.error(
                    "rag_batch_upsert_failed project_id=%s batch_start=%d error=%s",
                    project_id,
                    batch_start,
                    exc,
                )
                raise

        return total_added

    async def query(
        self,
        project_id: str,
        query_text: str,
        top_k: int = 5,
        file_filter: Optional[List[str]] = None,
        settings=None,
    ) -> List[RetrievedChunk]:
        """
        Semantic similarity search scoped to a single project.

        Returns chunks ordered by descending relevance (highest similarity first).
        """
        collection = self._get_or_create_collection(project_id, settings)

        total_in_col = collection.count()
        if total_in_col == 0:
            return []

        # Build where filter — always include project_id guard (defence-in-depth)
        where: Dict[str, Any] = {"project_id": {"$eq": project_id}}
        if file_filter:
            where = {
                "$and": [
                    {"project_id": {"$eq": project_id}},
                    {"file_path": {"$in": file_filter}},
                ]
            }

        results = collection.query(
            query_texts=[query_text],
            n_results=min(top_k, total_in_col),
            where=where,
            include=["documents", "metadatas", "distances"],
        )

        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]
        distances = (results.get("distances") or [[]])[0]

        chunks: List[RetrievedChunk] = []
        for doc, meta, dist in zip(docs, metas, distances):
            # Cosine distance → similarity score (0–1, higher is better)
            score = round(max(0.0, 1.0 - dist / 2.0), 4)
            chunks.append(
                RetrievedChunk(
                    chunk_id=meta.get("chunk_id", ""),
                    file_path=meta.get("file_path", ""),
                    content=doc,
                    score=score,
                    metadata=meta,
                )
            )

        logger.info(
            "rag_query_complete project_id=%s top_k=%d returned=%d",
            project_id,
            top_k,
            len(chunks),
            extra=log_extra(query_preview=query_text[:80]),
        )
        return chunks

    async def delete_project_index(self, project_id: str) -> int:
        """Delete all vectors for a project. Returns the number of chunks deleted."""
        client = self._get_client()
        name = _collection_name(project_id)
        col = self._get_collection_raw(project_id)
        if col is None:
            logger.info("rag_delete_noop project_id=%s (no collection found)", project_id)
            return 0
        count = col.count()
        client.delete_collection(name=name)
        logger.info("rag_index_deleted project_id=%s chunks=%d", project_id, count)
        return count

    async def delete_file_chunks(self, project_id: str, file_path: str) -> int:
        """Delete all chunks for a specific file within a project."""
        col = self._get_collection_raw(project_id)
        if col is None:
            return 0
        existing = col.get(where={"file_path": {"$eq": file_path}})
        ids = existing.get("ids") or []
        if ids:
            col.delete(ids=ids)
        logger.info(
            "rag_file_chunks_deleted project_id=%s file=%s count=%d",
            project_id,
            file_path,
            len(ids),
        )
        return len(ids)

    def get_index_status(self, project_id: str) -> IndexingStatus:
        """Return the current state of a project's index without making an embedding call."""
        col = self._get_collection_raw(project_id)
        if col is None or col.count() == 0:
            return IndexingStatus(
                project_id=project_id,
                repository="",
                total_chunks=0,
                status="empty",
            )

        total = col.count()
        # Sample to discover indexed files, repo, and commit hash
        sample = col.peek(min(total, 500))
        metas: List[Dict[str, Any]] = sample.get("metadatas") or []

        file_paths = sorted({m.get("file_path", "") for m in metas if m.get("file_path")})
        repo = metas[0].get("repository", "") if metas else ""
        commit = metas[0].get("commit_hash", "") if metas else ""

        return IndexingStatus(
            project_id=project_id,
            repository=repo,
            total_chunks=total,
            indexed_files=file_paths,
            commit_hash=commit,
            status="ready",
        )


# Module-level singleton; tests inject a fresh instance with a tmp directory.
rag_vector_store = RagVectorStore()
