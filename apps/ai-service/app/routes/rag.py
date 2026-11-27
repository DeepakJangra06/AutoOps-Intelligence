"""RAG (Retrieval-Augmented Generation) API routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.auth import require_ai_service_token
from app.schemas.rag import (
    DeleteIndexRequest,
    DeleteIndexResponse,
    IndexRepositoryRequest,
    IndexRepositoryResponse,
    IndexStatusResponse,
    RetrieveChunksRequest,
    RetrieveChunksResponse,
)
from app.services.rag_service import rag_service

router = APIRouter(
    prefix="/api/rag",
    tags=["RAG"],
    dependencies=[Depends(require_ai_service_token)],
)


@router.post("/index", response_model=IndexRepositoryResponse, status_code=201)
async def index_repository(payload: IndexRepositoryRequest) -> IndexRepositoryResponse:
    """
    Index or re-index a project's repository files into ChromaDB.

    - Filters out secrets, build artefacts, unsupported file types.
    - Chunks files with configurable size / overlap.
    - Generates OpenAI embeddings and upserts into the project's vector collection.
    - Use ``forceReindex=true`` to wipe existing vectors before indexing.

    Requires OPENAI_API_KEY to be configured in the environment.
    """
    return await rag_service.index_repository(payload)


@router.post("/retrieve", response_model=RetrieveChunksResponse)
async def retrieve_chunks(payload: RetrieveChunksRequest) -> RetrieveChunksResponse:
    """
    Retrieve semantically similar code/config chunks for a user query.

    Returns the top-K most relevant chunks from the project's vector index.
    Returns ``index_status='empty'`` (not an error) when the project has no index yet.

    Requires OPENAI_API_KEY to be configured in the environment.
    """
    return await rag_service.retrieve_chunks(payload)


@router.delete("/index", response_model=DeleteIndexResponse)
async def delete_index(payload: DeleteIndexRequest) -> DeleteIndexResponse:
    """
    Delete all vectors for a project.

    Use this before re-indexing with a full rebuild, or when a project is removed.
    Safe to call even when no index exists (returns deleted_chunks=0).
    """
    return await rag_service.delete_index(payload)


@router.get("/status/{project_id}", response_model=IndexStatusResponse)
async def get_index_status(project_id: str) -> IndexStatusResponse:
    """
    Return the current state of a project's vector index.

    Does NOT make any embedding API calls — safe to call without an OpenAI key.
    """
    return rag_service.get_index_status(project_id)
