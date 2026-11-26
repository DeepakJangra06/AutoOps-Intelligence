"""Schemas for repository analysis."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field, HttpUrl


class AnalyzeRepositoryRequest(BaseModel):
    repository_url: HttpUrl
    branch: Optional[str] = Field(default="main", max_length=256)
    languages: List[str] = Field(default_factory=list)
    summary: Optional[str] = Field(
        default=None,
        max_length=10000,
        description="Optional pre-collected analysis summary from the API service",
    )


class AnalyzeRepositoryResponse(BaseModel):
    repository_url: str
    analysis: str
    model: str
    foundation: bool = True
    notes: str = "Repository analysis foundation endpoint verified. Deep RAG/LLM analysis arrives later."
