"""Schemas for the RAG (Retrieval-Augmented Generation) indexing and retrieval API."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import AliasChoices, BaseModel, Field, field_validator


# ---------------------------------------------------------------------------
# Shared / metadata types
# ---------------------------------------------------------------------------


class IndexingStatus(BaseModel):
    """Status of a project's vector index."""

    project_id: str
    repository: str
    total_chunks: int
    indexed_files: List[str] = Field(default_factory=list)
    skipped_files: List[str] = Field(default_factory=list)
    commit_hash: Optional[str] = None
    indexed_at: Optional[str] = None
    status: Literal["ready", "empty", "indexing", "error"] = "empty"


class ChunkMetadata(BaseModel):
    """Per-chunk metadata stored alongside each vector in ChromaDB."""

    project_id: str
    repository: str
    file_path: str
    chunk_id: str
    commit_hash: str = ""
    language: str = ""
    start_line: int = 0
    end_line: int = 0
    chunk_index: int = 0
    total_chunks_in_file: int = 1


class RetrievedChunk(BaseModel):
    """A single chunk returned by similarity search."""

    chunk_id: str
    file_path: str
    content: str
    score: float
    metadata: Dict[str, Any] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# Request schemas  — IndexableFile must come BEFORE IndexRepositoryRequest
# ---------------------------------------------------------------------------


class IndexableFile(BaseModel):
    """A single file to be indexed — path + raw text content."""

    path: str = Field(..., min_length=1, max_length=512)
    content: str = Field(..., max_length=200_000)
    commit_hash: str = Field(default="")

    @field_validator("path")
    @classmethod
    def validate_path_no_secrets(cls, v: str) -> str:
        """Reject files that are likely to contain secrets or credentials."""
        lower = v.lower()
        bare = lower.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
        blocked = (
            ".env",
            ".pem", ".p12", ".pfx", ".key",
            "id_rsa", "id_ed25519", "id_ecdsa",
            ".htpasswd",
            "kubeconfig",
        )
        blocked_contains = ("secrets", "credentials", "service_account", "serviceaccount")
        if any(bare == b or bare.endswith(b) for b in blocked):
            raise ValueError(
                f"File path '{v}' is blocked from indexing (potential credential file)."
            )
        if any(bc in lower for bc in blocked_contains) and lower.endswith(
            (".json", ".yaml", ".yml", ".toml")
        ):
            raise ValueError(
                f"File path '{v}' appears to be a secrets/credentials file and cannot be indexed."
            )
        return v


class IndexRepositoryRequest(BaseModel):
    """Request to index (or re-index) a project's repository into ChromaDB."""

    project_id: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("project_id", "projectId"),
    )
    repository_url: str = Field(
        ...,
        min_length=1,
        max_length=512,
        description="HTTPS repository URL, e.g. https://github.com/owner/repo",
        validation_alias=AliasChoices("repository_url", "repositoryUrl"),
    )
    commit_hash: str = Field(
        default="",
        max_length=64,
        description="Git commit SHA to tag the indexed chunks (optional)",
        validation_alias=AliasChoices("commit_hash", "commitHash"),
    )
    files: List[IndexableFile] = Field(
        ...,
        description="List of repository files to index (path + raw content)",
        min_length=1,
    )
    force_reindex: bool = Field(
        default=False,
        description="When true, delete existing vectors for this project before indexing",
        validation_alias=AliasChoices("force_reindex", "forceReindex"),
    )
    # Chunking tuning knobs (optional overrides)
    chunk_size: int = Field(
        default=600,
        ge=100,
        le=4000,
        description="Token budget per chunk (approximate — actual splits are char-based)",
        validation_alias=AliasChoices("chunk_size", "chunkSize"),
    )
    chunk_overlap: int = Field(
        default=80,
        ge=0,
        le=400,
        description="Token overlap between consecutive chunks",
        validation_alias=AliasChoices("chunk_overlap", "chunkOverlap"),
    )

    @field_validator("repository_url")
    @classmethod
    def validate_https_url(cls, v: str) -> str:
        if not (v.startswith("https://") or v.startswith("http://")):
            raise ValueError("repository_url must be an HTTP/HTTPS URL")
        return v.rstrip("/")


class RetrieveChunksRequest(BaseModel):
    """Request to retrieve semantically similar chunks for a query."""

    project_id: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("project_id", "projectId"),
    )
    query: str = Field(
        ...,
        min_length=1,
        max_length=4000,
        description="Natural-language query or developer question",
    )
    top_k: int = Field(
        default=5,
        ge=1,
        le=20,
        description="Number of top chunks to return",
        validation_alias=AliasChoices("top_k", "topK"),
    )
    file_filter: Optional[List[str]] = Field(
        default=None,
        description="Limit retrieval to specific file paths (optional)",
        validation_alias=AliasChoices("file_filter", "fileFilter"),
    )


class DeleteIndexRequest(BaseModel):
    """Request to delete the vector index for a project."""

    project_id: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("project_id", "projectId"),
    )


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------


class IndexRepositoryResponse(BaseModel):
    """Result of a repository indexing operation."""

    success: bool
    project_id: str
    repository: str
    total_chunks_indexed: int
    indexed_files: List[str] = Field(default_factory=list)
    skipped_files: List[str] = Field(default_factory=list)
    skipped_reasons: Dict[str, str] = Field(default_factory=dict)
    commit_hash: str = ""
    message: str = ""


class RetrieveChunksResponse(BaseModel):
    """Retrieval results for a user query."""

    project_id: str
    query: str
    chunks: List[RetrievedChunk] = Field(default_factory=list)
    total_retrieved: int
    index_status: Literal["ready", "empty"] = "ready"


class DeleteIndexResponse(BaseModel):
    """Result of a vector index deletion."""

    success: bool
    project_id: str
    deleted_chunks: int
    message: str = ""


class IndexStatusResponse(BaseModel):
    """Current state of a project's vector index."""

    project_id: str
    status: IndexingStatus
