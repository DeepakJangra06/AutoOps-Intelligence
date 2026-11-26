"""Foundation handlers that verify endpoint wiring without full AI feature logic."""

from __future__ import annotations

from app.core.config import get_settings
from app.core.logging import get_logger
from app.schemas.chat import ChatRequest, ChatResponse
from app.schemas.incident import InvestigateIncidentRequest, InvestigateIncidentResponse
from app.schemas.infrastructure import GenerateInfrastructureRequest, GenerateInfrastructureResponse
from app.schemas.repository import AnalyzeRepositoryRequest, AnalyzeRepositoryResponse
from app.schemas.risk import ExplainRiskRequest, ExplainRiskResponse
from app.services.llm_service import LLMService, llm_service

logger = get_logger(__name__)


class FoundationAIService:
    """
    Verifies request validation + LLM configuration for each AI route.

    Full Copilot / RAG / LangGraph behavior is intentionally deferred.
    When OPENAI_API_KEY is set, endpoints perform a lightweight LLM smoke call
    so the provider path is exercised; otherwise a clear configuration error is raised.
    """

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service
        self.settings = get_settings()

    async def chat(self, payload: ChatRequest) -> ChatResponse:
        logger.info("foundation_chat project_id=%s", payload.project_id)
        system = (
            "You are AutoOps Intelligence, a DevOps assistant. "
            "Respond briefly confirming the chat foundation is online."
        )
        user = payload.message
        if payload.context:
            user = f"Context:\n{payload.context}\n\nUser:\n{payload.message}"

        history = [{"role": m.role, "content": m.content} for m in payload.conversation_history]
        reply = await self.llm.acomplete(system_prompt=system, user_prompt=user, history=history)
        return ChatResponse(reply=reply, model=self.llm.model_name, foundation=True)

    async def analyze_repository(self, payload: AnalyzeRepositoryRequest) -> AnalyzeRepositoryResponse:
        logger.info("foundation_analyze_repository url=%s", payload.repository_url)
        system = (
            "You are AutoOps repository analyst. "
            "Provide a short foundation acknowledgment of the repository analysis request."
        )
        summary = payload.summary or "No pre-collected summary provided."
        langs = ", ".join(payload.languages) if payload.languages else "unknown"
        user = (
            f"Repository: {payload.repository_url}\n"
            f"Branch: {payload.branch}\n"
            f"Languages: {langs}\n"
            f"Summary: {summary}\n"
            "Confirm analysis foundation receipt in 2-3 sentences."
        )
        analysis = await self.llm.acomplete(system_prompt=system, user_prompt=user)
        return AnalyzeRepositoryResponse(
            repository_url=str(payload.repository_url),
            analysis=analysis,
            model=self.llm.model_name,
            foundation=True,
        )

    async def generate_infrastructure(
        self,
        payload: GenerateInfrastructureRequest,
    ) -> GenerateInfrastructureResponse:
        logger.info("foundation_generate_infrastructure project=%s", payload.project_name)
        system = (
            "You are AutoOps infrastructure advisor. "
            "Acknowledge the infrastructure generation request briefly. "
            "Do not invent production credentials or apply cluster changes."
        )
        stack = ", ".join(payload.stack) if payload.stack else "unspecified"
        include = ", ".join(payload.include)
        user = (
            f"Project: {payload.project_name}\n"
            f"Environment: {payload.environment}\n"
            f"Stack: {stack}\n"
            f"Artifacts: {include}\n"
            f"Requirements: {payload.requirements or 'none'}\n"
            "Confirm foundation receipt and recommend using existing template generators for now."
        )
        guidance = await self.llm.acomplete(system_prompt=system, user_prompt=user)
        return GenerateInfrastructureResponse(
            project_name=payload.project_name,
            guidance=guidance,
            artifacts_requested=list(payload.include),
            model=self.llm.model_name,
            foundation=True,
        )

    async def explain_risk(self, payload: ExplainRiskRequest) -> ExplainRiskResponse:
        logger.info("foundation_explain_risk score=%s deployment=%s", payload.risk_score, payload.deployment_id)
        system = (
            "You are AutoOps risk explainer. "
            "Provide a short foundation explanation acknowledging the risk payload."
        )
        factors = "; ".join(payload.contributing_factors) if payload.contributing_factors else "none provided"
        user = (
            f"Risk score: {payload.risk_score}\n"
            f"Level: {payload.risk_level or 'n/a'}\n"
            f"Recommendation: {payload.recommendation or 'n/a'}\n"
            f"Features: {payload.features}\n"
            f"Factors: {factors}\n"
            "Respond with a brief foundation risk explanation."
        )
        explanation = await self.llm.acomplete(system_prompt=system, user_prompt=user)
        return ExplainRiskResponse(
            explanation=explanation,
            risk_score=payload.risk_score,
            model=self.llm.model_name,
            foundation=True,
        )

    async def investigate_incident(
        self,
        payload: InvestigateIncidentRequest,
    ) -> InvestigateIncidentResponse:
        logger.info("foundation_investigate_incident project=%s", payload.project_id)
        system = (
            "You are AutoOps incident investigator. "
            "Acknowledge the investigation request and list placeholder likely causes and actions. "
            "Do not claim to have executed remediation."
        )
        symptoms = "; ".join(payload.symptoms) if payload.symptoms else "none"
        events = "; ".join(payload.recent_events) if payload.recent_events else "none"
        user = (
            f"Project: {payload.project_id}\n"
            f"Summary: {payload.incident_summary}\n"
            f"Symptoms: {symptoms}\n"
            f"Metrics: {payload.metrics}\n"
            f"Recent events: {events}\n"
            "Respond with a short foundation investigation narrative."
        )
        investigation = await self.llm.acomplete(system_prompt=system, user_prompt=user)
        return InvestigateIncidentResponse(
            investigation=investigation,
            likely_causes=[
                "Foundation placeholder — correlate metrics with recent deployments",
                "Foundation placeholder — inspect container restarts and error rate",
            ],
            recommended_actions=[
                "Review monitoring dashboard for the project",
                "Use existing self-healing evaluate endpoint in safe simulation mode",
                "Do not apply destructive cluster changes automatically",
            ],
            model=self.llm.model_name,
            foundation=True,
        )


foundation_ai_service = FoundationAIService()
