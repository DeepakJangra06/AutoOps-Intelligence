"""AI capability routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.auth import require_ai_service_token
from app.schemas.chat import ChatRequest, ChatResponse
from app.schemas.incident import InvestigateIncidentRequest, InvestigateIncidentResponse
from app.schemas.infrastructure import GenerateInfrastructureRequest, GenerateInfrastructureResponse
from app.schemas.rag import RetrieveChunksRequest
from app.schemas.repository import AnalyzeRepositoryRequest, AnalyzeRepositoryResponse
from app.schemas.risk import ExplainRiskRequest, ExplainRiskResponse
from app.services.copilot_service import copilot_service
from app.services.foundation_service import foundation_ai_service
from app.services.infra_generator_service import infra_generator_service
from app.services.incident_investigation_service import incident_investigation_service
from app.services.rag_service import rag_service
from app.services.risk_explainer_service import risk_explainer_service
from app.core.logging import get_logger

logger = get_logger(__name__)
router = APIRouter(
    prefix="/api/ai",
    tags=["AI"],
    dependencies=[Depends(require_ai_service_token)],
)


@router.post("/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest) -> ChatResponse:
    """
    DevOps Copilot chat endpoint.

    When the request includes a ``projectId``, this endpoint automatically
    performs a RAG retrieval from the project's vector index (if one exists)
    and injects the retrieved chunks into the LLM context.

    Falls back cleanly when no index exists (rag_chunks=[]).
    """
    rag_chunks = []
    if payload.project_id:
        try:
            retrieve_req = RetrieveChunksRequest(
                project_id=payload.project_id,
                query=payload.message or "",
                top_k=5,
            )
            rag_response = await rag_service.retrieve_chunks(retrieve_req)
            rag_chunks = rag_response.chunks
            if rag_chunks:
                logger.info(
                    "rag_context_injected project_id=%s chunks=%d",
                    payload.project_id,
                    len(rag_chunks),
                )
        except Exception as exc:  # noqa: BLE001
            # RAG retrieval is non-fatal — copilot still answers from metadata context
            logger.warning(
                "rag_retrieve_failed project_id=%s error=%s — continuing without RAG",
                payload.project_id,
                exc,
            )

    return await copilot_service.chat(payload, rag_chunks=rag_chunks)


@router.post("/analyze-repository", response_model=AnalyzeRepositoryResponse)
async def analyze_repository(payload: AnalyzeRepositoryRequest) -> AnalyzeRepositoryResponse:
    return await foundation_ai_service.analyze_repository(payload)


@router.post("/generate-infrastructure", response_model=GenerateInfrastructureResponse)
async def generate_infrastructure(
    payload: GenerateInfrastructureRequest,
) -> GenerateInfrastructureResponse:
    return await infra_generator_service.generate(payload)


@router.post("/explain-risk", response_model=ExplainRiskResponse)
async def explain_risk(payload: ExplainRiskRequest) -> ExplainRiskResponse:
    return await risk_explainer_service.explain(payload)


@router.post("/investigate-incident", response_model=InvestigateIncidentResponse)
async def investigate_incident(payload: InvestigateIncidentRequest) -> InvestigateIncidentResponse:
    return await incident_investigation_service.investigate(payload)
