"""Schemas for DevOps Copilot chat."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import AliasChoices, BaseModel, Field, model_validator


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"] = "user"
    content: str = Field(..., min_length=1, max_length=16000)


class ProjectFileSnippet(BaseModel):
    path: str = Field(..., min_length=1, max_length=512)
    source: Literal["repository", "generated"] = "repository"
    content: str = Field(..., max_length=16000)


class ProjectDeploymentContext(BaseModel):
    id: str
    version: str
    status: str
    risk_score: int = 0
    failure_reason: Optional[str] = None
    commit_hash: Optional[str] = None
    started_at: Optional[str] = None
    failed_steps: List[str] = Field(default_factory=list)


class ProjectContextPayload(BaseModel):
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    repository_url: Optional[str] = None
    analysis_status: Optional[str] = None
    detected_languages: List[str] = Field(default_factory=list)
    detected_frameworks: List[str] = Field(default_factory=list)
    detected_technologies: List[str] = Field(default_factory=list)
    structured_analysis: Optional[Dict[str, Any]] = None
    repository_files: List[str] = Field(default_factory=list)
    generated_infrastructure_files: List[str] = Field(default_factory=list)
    file_excerpts: List[ProjectFileSnippet] = Field(default_factory=list)
    infrastructure_validation_issues: List[str] = Field(default_factory=list)
    recent_deployments: List[ProjectDeploymentContext] = Field(default_factory=list)
    health_summary: Optional[Dict[str, Any]] = None
    context_warnings: List[str] = Field(default_factory=list)


class ChatRequest(BaseModel):
    message: Optional[str] = Field(
        default=None,
        max_length=8000,
        validation_alias=AliasChoices("userMessage", "user_message", "message"),
        description="Developer question or prompt",
    )
    conversation_history: List[ChatMessage] = Field(default_factory=list)
    project_id: Optional[str] = Field(
        default=None,
        max_length=128,
        validation_alias=AliasChoices("project_id", "projectId"),
    )
    conversation_id: Optional[str] = Field(
        default=None,
        max_length=128,
        validation_alias=AliasChoices("conversation_id", "conversationId"),
    )
    context: Optional[str] = Field(
        default=None,
        max_length=25000,
        description="Optional serialized repository or deployment context",
    )
    project_context: Optional[ProjectContextPayload] = Field(
        default=None,
        description="Structured project metadata, repository files, and deployment context",
    )

    @model_validator(mode="after")
    def validate_non_empty_message(self) -> "ChatRequest":
        if not self.message or not self.message.strip():
            raise ValueError("userMessage (or message) must not be empty")
        self.message = self.message.strip()
        return self


class CopilotStructuredOutput(BaseModel):
    """Structured JSON output expected from the Copilot LLM."""

    answer: str = Field(..., min_length=1)
    relevant_files: List[str] = Field(default_factory=list)
    suggested_actions: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class ChatResponse(BaseModel):
    answer: str
    reply: str
    relevant_files: List[str] = Field(default_factory=list)
    suggested_actions: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    model: str
    conversation_id: Optional[str] = None
    project_id: Optional[str] = None
    foundation: bool = False
