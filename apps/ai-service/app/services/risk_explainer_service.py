"""LLM-based Deployment Risk Explanation service."""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List

from app.core.logging import get_logger, log_extra
from app.schemas.risk import (
    ExplainRiskRequest,
    ExplainRiskResponse,
    RiskExplainerLLMStructuredOutput,
)
from app.services.llm_service import LLMService, llm_service

logger = get_logger(__name__)

_FABRICATED_METRIC_RE = re.compile(
    r"\b(auc|roc[-_ ]?auc|accuracy|precision|recall|f1(?:[-_ ]score)?)\b",
    re.IGNORECASE,
)
_IMPORTANCE_RE = re.compile(r"\b(?:feature\s+)?importance\b", re.IGNORECASE)

_SYSTEM_PROMPT = """You are AutoOps Intelligence Deployment Risk Analyst.

Your job is to explain a machine-learning deployment risk prediction in clear, practical engineering language.

STRICT RULES:
1. NEVER alter, override, or question the ML model's `risk_score`, `failure_probability`, `risk_level`, `recommendation`, or `model_version`. Those are authoritative policy outputs. Do not include alternative scores.
2. NEVER fabricate model accuracy metrics (AUC, F1, precision, recall, accuracy) or feature importance weights that were not explicitly provided in `relevant_features`.
3. CLEARLY DISTINGUISH between:
   - `observed_evidence`: concrete facts directly from the ML prediction and deployment telemetry (e.g., exact feature values, test failure counts, coverage %, rollback count, model version, or provided feature importance).
   - `llm_hypotheses`: your engineering interpretations, inferred root causes, or potential failure modes not directly measured by the model.
4. Suggest concrete `suggested_tests` and `deployment_precautions` tailored to the observed risk factors and policy decision (`AUTOMATIC_DEPLOYMENT`, `MANUAL_APPROVAL`, or `BLOCK_DEPLOYMENT`).
5. For contributing_factors, set `is_observed_evidence` true only when `evidence` cites a numeric/telemetry value from the input. Interpretations belong in `llm_hypotheses`.

OUTPUT FORMAT:
Respond with a valid JSON object matching this exact schema (no markdown fences, no extra prose):
{
  "explanation": "Clear 2-4 sentence executive + technical explanation of the deployment risk.",
  "observed_evidence": ["Factual evidence item from ML prediction or feature snapshot"],
  "llm_hypotheses": ["Clearly labeled LLM-generated hypothesis about potential failure modes"],
  "contributing_factors": [
    {
      "factor": "Short factor name",
      "evidence": "Observed metric value",
      "impact_direction": "increases_risk | reduces_risk | neutral",
      "is_observed_evidence": true
    }
  ],
  "suggested_tests": ["Concrete test to add or re-run"],
  "deployment_precautions": ["Concrete deployment safeguard or rollout precaution"],
  "warnings": ["Any missing telemetry or caveat"]
}"""


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, flags=re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return text


def _is_fabricated_metric_claim(text: str) -> bool:
    """No model-performance metrics are part of the explanation request contract."""
    return bool(_FABRICATED_METRIC_RE.search(text))


def _is_unverified_importance_claim(text: str, payload: ExplainRiskRequest) -> bool:
    if not _IMPORTANCE_RE.search(text):
        return False
    for feature in payload.relevant_features:
        name = feature.get("name")
        importance = feature.get("importance")
        if (
            isinstance(name, str)
            and importance is not None
            and re.search(rf"\b{re.escape(name)}\b", text, re.IGNORECASE)
            and re.search(rf"(?<![\d.]){re.escape(str(importance))}(?![\d.])", text)
        ):
            return False
    return True


def _is_unsupported_model_claim(text: str, payload: ExplainRiskRequest) -> bool:
    return _is_fabricated_metric_claim(text) or _is_unverified_importance_claim(text, payload)


def _mentions_observed_value(text: str, payload: ExplainRiskRequest) -> bool:
    observed_features = dict(payload.features or {})
    for feature in payload.relevant_features:
        observed_features[feature.get("name", "")] = feature.get("value")
    for name, value in observed_features.items():
        if isinstance(name, str) and isinstance(value, (int, float)) and not isinstance(value, bool):
            token = re.escape(str(value))
            if re.search(rf"\b{re.escape(name)}\s*(?:=|:)\s*{token}(?![\d.])", text, re.IGNORECASE):
                return True
    return False


def _contradicts_authoritative_prediction(text: str, payload: ExplainRiskRequest) -> bool:
    level_claims = re.findall(
        r"\brisk(?:[_\s-]*(?:level|category))?\s*(?:is|=|:)?\s*(low|medium|high)\b"
        r"|\b(low|medium|high)[\s-]+(?:deployment[\s-]+)?risk\b",
        text,
        re.IGNORECASE,
    )
    if any(
        level.upper() != (payload.risk_level or "").upper()
        for claim in level_claims
        for level in claim
        if level
    ):
        return True

    action_claims = re.findall(
        r"\b(AUTOMATIC_DEPLOYMENT|MANUAL_APPROVAL|BLOCK_DEPLOYMENT)\b",
        text,
        re.IGNORECASE,
    )
    if any(action.upper() != (payload.recommendation or "").upper() for action in action_claims):
        return True
    if re.search(r"\b(?:automatic(?:ally)? deploy(?:ment)?|auto-deploy)\b", text, re.IGNORECASE):
        if payload.recommendation != "AUTOMATIC_DEPLOYMENT":
            return True
    if re.search(r"\brequire(?:s|d)? approval\b", text, re.IGNORECASE):
        if payload.recommendation != "MANUAL_APPROVAL":
            return True
    if re.search(r"\bblock(?:ed|ing)? deployment\b|\bpending review\b", text, re.IGNORECASE):
        if payload.recommendation != "BLOCK_DEPLOYMENT":
            return True

    score_claims = re.findall(
        r"\b(?:risk(?:_score|\s+score)?|failure probability)\s*(?:is|=|of|:)?\s*(\d+(?:\.\d+)?)\s*(%)?",
        text,
        re.IGNORECASE,
    )
    score_claims.extend(
        (number, "%")
        for number in re.findall(
            r"(\d+(?:\.\d+)?)\s*%\s*(?:deployment\s+)?(?:failure\s+)?risk\b",
            text,
            re.IGNORECASE,
        )
    )
    for number, percent in score_claims:
        claimed = float(number)
        expected = [payload.risk_score] if percent else [payload.risk_score, payload.failure_probability]
        if not any(value is not None and abs(claimed - value) < 0.01 for value in expected):
            return True
    return False


def _build_observed_evidence_baseline(payload: ExplainRiskRequest) -> List[str]:
    """Build deterministic observed-evidence facts directly from ML output & features."""
    items: List[str] = [
        f"ML Prediction: risk_score={payload.risk_score}%, risk_level={payload.risk_level or 'UNSPECIFIED'}, recommendation={payload.recommendation or 'UNSPECIFIED'} (model_version={payload.model_version or 'unknown'})."
    ]
    if payload.failure_probability is not None:
        items.append(f"ML failure_probability={payload.failure_probability} (authoritative; not LLM-estimated).")
    if payload.confidence is not None:
        items.append(f"Model decision-margin confidence: {round(payload.confidence * 100)}% (distance from 0.5, not reported accuracy).")

    f = payload.features or {}
    if f:
        highlights = []
        for key in (
            "test_failures",
            "test_coverage",
            "files_changed",
            "lines_added",
            "lines_deleted",
            "code_complexity",
            "modules_affected",
            "previous_deployment_failures",
            "deployment_frequency",
            "previous_rollback_count",
        ):
            if key in f:
                highlights.append(f"{key}={f[key]}")
        if highlights:
            items.append("Observed deployment telemetry: " + ", ".join(highlights) + ".")
    for feature in payload.relevant_features:
        if feature.get("importance") is not None:
            items.append(
                f"Model feature information: {feature.get('name')} value={feature.get('value')}, "
                f"normalized importance={feature.get('importance')} (provided by the estimator)."
            )
    return items


class RiskExplainerService:
    """Explains ML deployment risk predictions without mutating model outputs."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    async def explain(self, payload: ExplainRiskRequest) -> ExplainRiskResponse:
        logger.info(
            "risk_explain_start",
            extra=log_extra(
                deployment_id=payload.deployment_id,
                risk_score=payload.risk_score,
                risk_level=payload.risk_level,
                model_version=payload.model_version,
            ),
        )

        context_payload: Dict[str, Any] = {
            "deployment_id": payload.deployment_id,
            "ml_prediction": {
                "risk_score_percent": payload.risk_score,
                "failure_probability": payload.failure_probability,
                "risk_level": payload.risk_level,
                "recommendation": payload.recommendation,
                "confidence": payload.confidence,
                "model_version": payload.model_version,
                "policy_thresholds": payload.policy_thresholds,
            },
            "features": payload.features,
            "relevant_features": payload.relevant_features,
            "contributing_factors": payload.contributing_factors,
            "instructions": "Echo ML fields only in prose. Do not replace them. Label hypotheses separately from observed evidence.",
        }

        user_prompt = (
            "ML_PREDICTION_AND_TELEMETRY:\n"
            + json.dumps(context_payload, indent=2)
            + "\n\nExplain this deployment risk prediction following the JSON schema."
        )

        raw_output = await self.llm.acomplete(
            system_prompt=_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_mode=True,
        )

        parsed = self._parse_output(raw_output)
        baseline_evidence = _build_observed_evidence_baseline(payload)
        dropped_claims = any(
            _is_unsupported_model_claim(item, payload)
            for item in [
                parsed.explanation,
                *parsed.observed_evidence,
                *parsed.llm_hypotheses,
                *parsed.suggested_tests,
                *parsed.deployment_precautions,
                *parsed.warnings,
                *(factor.factor for factor in parsed.contributing_factors),
                *(factor.evidence for factor in parsed.contributing_factors),
            ]
        )
        conflicting_narrative = _contradicts_authoritative_prediction(parsed.explanation, payload)
        explanation = (
            f"The ML model predicts {payload.risk_score}% deployment failure risk "
            f"({payload.risk_level or 'risk level unavailable'}) with policy action "
            f"{payload.recommendation or 'unavailable'}. The generated narrative was omitted "
            "because it conflicted with the authoritative prediction or included unverified model metrics."
            if _is_unsupported_model_claim(parsed.explanation, payload)
            or conflicting_narrative
            else parsed.explanation
        )
        hypotheses = [
            item if item.lower().startswith(("hypothesis:", "llm"))
            else f"LLM hypothesis: {item}"
            for item in parsed.llm_hypotheses
            if not _is_unsupported_model_claim(item, payload)
        ]
        factors = []
        for factor in parsed.contributing_factors:
            if _is_unsupported_model_claim(factor.factor, payload) or _is_unsupported_model_claim(
                factor.evidence, payload
            ):
                continue
            is_observed = factor.is_observed_evidence and _mentions_observed_value(factor.evidence, payload)
            evidence = factor.evidence
            if factor.is_observed_evidence and not is_observed:
                evidence = f"LLM hypothesis (not verified by telemetry): {evidence}"
                hypotheses.append(f"LLM hypothesis: {factor.factor} — {factor.evidence}")
            factors.append(
                factor.model_copy(update={"evidence": evidence, "is_observed_evidence": is_observed})
            )
        suggested_tests = [
            item
            for item in parsed.suggested_tests
            if not _is_unsupported_model_claim(item, payload)
        ]
        deployment_precautions = [
            item
            for item in parsed.deployment_precautions
            if not _is_unsupported_model_claim(item, payload)
        ]
        extra_warnings = [
            item for item in parsed.warnings if not _is_unsupported_model_claim(item, payload)
        ]
        if dropped_claims:
            extra_warnings.append(
                "Removed LLM claims about model-performance metrics or feature importance that were not verified by the ML payload."
            )
        if conflicting_narrative:
            extra_warnings.append("Omitted LLM narrative that conflicted with the authoritative ML prediction.")

        logger.info(
            "risk_explain_complete",
            extra=log_extra(
                deployment_id=payload.deployment_id,
                factors_count=len(factors),
                tests_count=len(suggested_tests),
            ),
        )

        # Authoritative ML fields are ALWAYS echoed verbatim from `payload` — never from LLM output
        return ExplainRiskResponse(
            explanation=explanation,
            risk_score=payload.risk_score,
            failure_probability=payload.failure_probability,
            risk_level=payload.risk_level,
            recommendation=payload.recommendation,
            model_version=payload.model_version,
            observed_evidence=baseline_evidence,
            llm_hypotheses=hypotheses,
            contributing_factors=factors,
            suggested_tests=suggested_tests,
            deployment_precautions=deployment_precautions,
            warnings=extra_warnings,
            model=self.llm.model_name,
            foundation=False,
        )

    def _parse_output(self, raw_output: str) -> RiskExplainerLLMStructuredOutput:
        cleaned = _strip_json_fences(raw_output)
        try:
            data = json.loads(cleaned)
            if isinstance(data, dict) and "explanation" in data:
                return RiskExplainerLLMStructuredOutput.model_validate(data)
        except Exception:  # noqa: BLE001
            pass

        return RiskExplainerLLMStructuredOutput(
            explanation=raw_output.strip(),
            observed_evidence=[],
            llm_hypotheses=[],
            contributing_factors=[],
            suggested_tests=[],
            deployment_precautions=[],
            warnings=["LLM response did not match structured JSON schema; showing narrative text only."],
        )


risk_explainer_service = RiskExplainerService()
