"""
RAG Service — orchestrates document processing, embedding, storage, and retrieval.

This is the top-level entry point called by route handlers.  It coordinates:
  1. rag_document_processor  — filter + chunk files
  2. rag_vector_store        — embed + store / query ChromaDB
  3. Returns typed Pydantic response schemas
"""

from __future__ import annotations

import time
from typing import Optional
from urllib.parse import urlparse

from app.core.logging import get_logger, log_extra
from app.schemas.rag import (
    DeleteIndexRequest,
    DeleteIndexResponse,
    IndexRepositoryRequest,
    IndexRepositoryResponse,
    IndexStatusResponse,
    RetrieveChunksRequest,
    RetrieveChunksResponse,
)
from app.services.rag_document_processor import process_files
from app.services.rag_vector_store import RagVectorStore, rag_vector_store

logger = get_logger(__name__)


def _extract_repo_name(url: str) -> str:
    """Turn https://github.com/owner/repo[.git] → 'owner/repo'."""
    try:
        path = urlparse(url).path.strip("/").removesuffix(".git")
        parts = [p for p in path.split("/") if p]
        if len(parts) >= 2:
            return f"{parts[0]}/{parts[1]}"
        return path or url
    except Exception:
        return url


class RagService:
    """High-level RAG operations: index, retrieve, delete, status."""

    def __init__(self, vector_store: Optional[RagVectorStore] = None) -> None:
        self._store = vector_store or rag_vector_store

    async def index_repository(
        self,
        request: IndexRepositoryRequest,
        settings=None,
    ) -> IndexRepositoryResponse:
        """
        Process, chunk, embed, and store a batch of repository files.

        Steps:
          1. Optionally delete existing index (force_reindex=True).
          2. Filter + chunk files via document processor.
          3. Upsert chunks to ChromaDB (triggers OpenAI embeddings).
          4. Return summary with indexed/skipped file lists.
        """
        project_id = request.project_id
        repository = _extract_repo_name(request.repository_url)
        t0 = time.perf_counter()

        logger.info(
            "rag_index_start project_id=%s repository=%s files=%d force=%s",
            project_id,
            repository,
            len(request.files),
            request.force_reindex,
            extra=log_extra(commit_hash=request.commit_hash),
        )

        # 1. Force re-index: wipe existing vectors first
        if request.force_reindex:
            await self._store.delete_project_index(project_id)

        # 2. Filter + chunk
        chunks, skipped = process_files(
            project_id=project_id,
            repository=repository,
            files=request.files,
            chunk_size=request.chunk_size,
            chunk_overlap=request.chunk_overlap,
        )

        indexed_files = sorted({c.metadata.file_path for c in chunks})
        skipped_files = sorted(skipped.keys())

        if not chunks:
            logger.warning(
                "rag_index_no_chunks project_id=%s skipped=%d",
                project_id,
                len(skipped),
            )
            return IndexRepositoryResponse(
                success=True,
                project_id=project_id,
                repository=repository,
                total_chunks_indexed=0,
                indexed_files=[],
                skipped_files=skipped_files,
                skipped_reasons=skipped,
                commit_hash=request.commit_hash,
                message="No indexable content after filtering. Verify file types.",
            )

        # 3. Upsert to vector store (embedding happens inside)
        total_added = await self._store.add_chunks(
            project_id=project_id,
            chunks=chunks,
            settings=settings,
        )

        elapsed = round((time.perf_counter() - t0) * 1000)
        logger.info(
            "rag_index_complete project_id=%s chunks=%d elapsed_ms=%d",
            project_id,
            total_added,
            elapsed,
            extra=log_extra(indexed_files=indexed_files[:20]),
        )

        return IndexRepositoryResponse(
            success=True,
            project_id=project_id,
            repository=repository,
            total_chunks_indexed=total_added,
            indexed_files=indexed_files,
            skipped_files=skipped_files,
            skipped_reasons=skipped,
            commit_hash=request.commit_hash,
            message=(
                f"Indexed {total_added} chunk(s) from {len(indexed_files)} file(s) "
                f"in {elapsed}ms."
            ),
        )

    async def retrieve_chunks(
        self,
        request: RetrieveChunksRequest,
        settings=None,
    ) -> RetrieveChunksResponse:
        """
        Retrieve the most semantically similar chunks to a user's question.

        Returns empty result with index_status='empty' when no index exists,
        instead of raising an error (the caller handles empty index gracefully).
        """
        project_id = request.project_id

        # Short-circuit if the index is empty (saves an embedding API call)
        status = self._store.get_index_status(project_id)
        if status.total_chunks == 0:
            return RetrieveChunksResponse(
                project_id=project_id,
                query=request.query,
                chunks=[],
                total_retrieved=0,
                index_status="empty",
            )

        chunks = await self._store.query(
            project_id=project_id,
            query_text=request.query,
            top_k=request.top_k,
            file_filter=request.file_filter,
            settings=settings,
        )

        return RetrieveChunksResponse(
            project_id=project_id,
            query=request.query,
            chunks=chunks,
            total_retrieved=len(chunks),
            index_status="ready",
        )

    async def delete_index(self, request: DeleteIndexRequest) -> DeleteIndexResponse:
        """Delete all vectors for a project."""
        deleted = await self._store.delete_project_index(request.project_id)
        return DeleteIndexResponse(
            success=True,
            project_id=request.project_id,
            deleted_chunks=deleted,
            message=f"Deleted {deleted} chunk(s) for project {request.project_id}.",
        )

    def get_index_status(self, project_id: str) -> IndexStatusResponse:
        """Return the current index state for a project."""
        status = self._store.get_index_status(project_id)
        return IndexStatusResponse(project_id=project_id, status=status)


# Module-level singleton
rag_service = RagService()
