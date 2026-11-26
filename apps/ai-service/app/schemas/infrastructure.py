"""Schemas for AI-assisted infrastructure generation."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import AliasChoices, BaseModel, Field


class RepoFileExcerpt(BaseModel):
    path: str = Field(..., min_length=1, max_length=512)
    content: str = Field(..., max_length=24000)


class GenerateInfrastructureRequest(BaseModel):
    project_name: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("project_name", "projectName"),
    )
    repository_url: Optional[str] = Field(
        default=None,
        max_length=512,
        validation_alias=AliasChoices("repository_url", "repositoryUrl"),
    )
    stack: List[str] = Field(default_factory=list, description="Detected languages/frameworks")
    environment: Literal["development", "staging", "production"] = "development"
    include: List[Literal["dockerfile", "docker_compose", "kubernetes", "cicd", "terraform"]] = Field(
        default_factory=lambda: ["dockerfile", "docker_compose", "kubernetes", "cicd"],
    )
    requirements: Optional[str] = Field(default=None, max_length=8000)

    # Verified repository analysis metadata
    detected_languages: List[str] = Field(default_factory=list)
    detected_frameworks: List[str] = Field(default_factory=list)
    detected_technologies: List[str] = Field(default_factory=list)
    dependencies: List[str] = Field(default_factory=list)
    detected_ports: List[int] = Field(default_factory=list)
    build_commands: List[str] = Field(default_factory=list)
    start_commands: List[str] = Field(default_factory=list)
    file_excerpts: List[RepoFileExcerpt] = Field(default_factory=list)
    structured_analysis: Optional[Dict[str, Any]] = None
    options: Optional[Dict[str, Any]] = None


class InfraValidationIssue(BaseModel):
    file: str
    severity: Literal["error", "warning"]
    code: str
    message: str
    line: Optional[int] = None


class InfraValidationSummary(BaseModel):
    total_files: int
    total_errors: int
    total_warnings: int
    score: int


class GeneratedInfraFile(BaseModel):
    filename: str
    path: str
    category: Literal["docker", "kubernetes", "cicd", "terraform"]
    file_type: Literal["dockerfile", "yaml", "hcl"] = "yaml"
    description: str = ""
    content: str
    validation_issues: List[InfraValidationIssue] = Field(default_factory=list)


class InfraDecision(BaseModel):
    area: str
    decision: str
    evidence: str = ""
    reason: str = ""


class InfraLLMStructuredOutput(BaseModel):
    guidance: str = ""
    files: List[GeneratedInfraFile] = Field(default_factory=list)
    decisions: List[InfraDecision] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class GenerateInfrastructureResponse(BaseModel):
    project_name: str
    guidance: str
    files: List[GeneratedInfraFile] = Field(default_factory=list)
    decisions: List[InfraDecision] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    validation_passed: bool = True
    validation_summary: InfraValidationSummary = Field(
        default_factory=lambda: InfraValidationSummary(
            total_files=0, total_errors=0, total_warnings=0, score=100
        )
    )
    review_required: bool = True
    auto_deploy_blocked: bool = True
    artifacts_requested: List[str] = Field(default_factory=list)
    model: str
    foundation: bool = False
