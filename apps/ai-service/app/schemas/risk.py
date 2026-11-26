"""Schemas for LLM-based deployment risk explanation."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import AliasChoices, BaseModel, Field


class ExplainRiskRequest(BaseModel):
    risk_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        validation_alias=AliasChoices("risk_score", "riskScore", "risk_percentage", "riskPercentage"),
        description="Authoritative ML risk percentage (0-100). Never overwritten by the LLM.",
    )
    failure_probability: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=1.0,
        validation_alias=AliasChoices("failure_probability", "failureProbability", "risk_score_probability"),
    )
    risk_level: Optional[str] = Field(
        default=None,
        max_length=64,
        validation_alias=AliasChoices("risk_level", "riskLevel"),
    )
    recommendation: Optional[str] = Field(default=None, max_length=64)
    model_version: Optional[str] = Field(
        default=None,
        max_length=64,
        validation_alias=AliasChoices("model_version", "modelVersion"),
    )
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    features: Dict[str, Any] = Field(default_factory=dict)
    relevant_features: List[Dict[str, Any]] = Field(
        default_factory=list,
        validation_alias=AliasChoices("relevant_features", "relevantFeatures"),
    )
    contributing_factors: List[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("contributing_factors", "contributingFactors"),
    )
    deployment_id: Optional[str] = Field(
        default=None,
        max_length=128,
        validation_alias=AliasChoices("deployment_id", "deploymentId"),
    )
    policy_thresholds: Optional[Dict[str, int]] = Field(default=None)


class RiskFactorExplanation(BaseModel):
    factor: str
    evidence: str
    impact_direction: Literal["increases_risk", "reduces_risk", "neutral"] = "neutral"
    is_observed_evidence: bool = True


class RiskExplainerLLMStructuredOutput(BaseModel):
    explanation: str = Field(..., min_length=1)
    observed_evidence: List[str] = Field(default_factory=list)
    llm_hypotheses: List[str] = Field(default_factory=list)
    contributing_factors: List[RiskFactorExplanation] = Field(default_factory=list)
    suggested_tests: List[str] = Field(default_factory=list)
    deployment_precautions: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class ExplainRiskResponse(BaseModel):
    explanation: str
    risk_score: float
    failure_probability: Optional[float] = None
    risk_level: Optional[str] = None
    recommendation: Optional[str] = None
    model_version: Optional[str] = None
    observed_evidence: List[str] = Field(default_factory=list)
    llm_hypotheses: List[str] = Field(default_factory=list)
    contributing_factors: List[RiskFactorExplanation] = Field(default_factory=list)
    suggested_tests: List[str] = Field(default_factory=list)
    deployment_precautions: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    model: str
    foundation: bool = False
