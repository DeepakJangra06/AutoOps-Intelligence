"""Application settings loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_SERVICE_ROOT = Path(__file__).resolve().parents[2]
_REPO_ROOT = _SERVICE_ROOT.parent.parent


class Settings(BaseSettings):
    """Configurable AI service settings. Secrets come from env only."""

    model_config = SettingsConfigDict(
        # Load repo root .env first, then allow apps/ai-service/.env to override it.
        env_file=(str(_REPO_ROOT / ".env"), str(_SERVICE_ROOT / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    ai_service_host: str = Field(default="0.0.0.0", alias="AI_SERVICE_HOST")
    ai_service_port: int = Field(default=8001, alias="AI_SERVICE_PORT")
    ai_service_env: str = Field(default="development", alias="AI_SERVICE_ENV")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    openai_model: str = Field(default="gpt-4o-mini", alias="OPENAI_MODEL")
    openai_temperature: float = Field(default=0.2, alias="OPENAI_TEMPERATURE")
    openai_max_tokens: int = Field(default=2048, alias="OPENAI_MAX_TOKENS")
    openai_timeout_seconds: float = Field(default=60.0, alias="OPENAI_TIMEOUT_SECONDS")
    openai_max_retries: int = Field(default=2, alias="OPENAI_MAX_RETRIES")

    ai_service_internal_token: str = Field(
        default="",
        alias="AI_SERVICE_INTERNAL_TOKEN",
        description="Shared secret required for API-to-AI business requests",
    )
    agentic_healing_internal_token: str = Field(
        default="",
        alias="AGENTIC_HEALING_INTERNAL_TOKEN",
        description="Shared secret for authenticated API-to-AI workflow calls",
    )
    agentic_healing_executor_url: str = Field(
        default="http://localhost:4000/api/internal/agentic-healing",
        alias="AGENTIC_HEALING_EXECUTOR_URL",
    )

    # RAG / ChromaDB settings
    chroma_persist_dir: str = Field(
        default="./data/chroma",
        alias="CHROMA_PERSIST_DIR",
        description="Directory where ChromaDB stores its persistent vector data",
    )
    chroma_host: str = Field(default="", alias="CHROMA_HOST")
    chroma_port: int = Field(default=8000, ge=1, le=65535, alias="CHROMA_PORT")
    rag_embedding_model: str = Field(
        default="text-embedding-3-small",
        alias="RAG_EMBEDDING_MODEL",
        description="OpenAI embedding model used for RAG",
    )
    rag_top_k: int = Field(
        default=5,
        ge=1,
        le=20,
        alias="RAG_TOP_K",
        description="Default number of RAG chunks to retrieve per query",
    )
    rag_chunk_size: int = Field(
        default=600,
        ge=100,
        le=4000,
        alias="RAG_CHUNK_SIZE",
        description="Approximate token budget per RAG chunk",
    )
    rag_chunk_overlap: int = Field(
        default=80,
        ge=0,
        le=400,
        alias="RAG_CHUNK_OVERLAP",
        description="Approximate token overlap between consecutive RAG chunks",
    )

    cors_origins: str = Field(
        default="http://localhost:5173,http://localhost:4000",
        alias="CORS_ORIGINS",
    )

    @field_validator("openai_temperature")
    @classmethod
    def validate_temperature(cls, value: float) -> float:
        if not 0.0 <= value <= 2.0:
            raise ValueError("OPENAI_TEMPERATURE must be between 0.0 and 2.0")
        return value

    @property
    def cors_origin_list(self) -> List[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def openai_configured(self) -> bool:
        return bool(self.openai_api_key and self.openai_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
