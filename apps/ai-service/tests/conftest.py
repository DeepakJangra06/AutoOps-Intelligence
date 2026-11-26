"""Shared pytest fixtures for the AI service."""

from __future__ import annotations

from typing import Any, AsyncGenerator, Dict, List, Optional

import pytest
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.services.copilot_service import copilot_service
from app.services.foundation_service import foundation_ai_service
from app.services.infra_generator_service import infra_generator_service
from app.services.llm_service import LLMService, llm_service
from app.services.risk_explainer_service import risk_explainer_service


def _refresh_runtime(settings: Settings) -> None:
    llm_service.settings = settings
    llm_service._client = None
    foundation_ai_service.settings = settings
    foundation_ai_service.llm = llm_service
    copilot_service.llm = llm_service
    infra_generator_service.llm = llm_service
    risk_explainer_service.llm = llm_service


@pytest.fixture
def settings_no_key(monkeypatch: pytest.MonkeyPatch) -> Settings:
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-4o-mini")
    monkeypatch.setenv("AI_SERVICE_ENV", "test")
    get_settings.cache_clear()
    settings = get_settings()
    _refresh_runtime(settings)
    yield settings
    get_settings.cache_clear()


@pytest.fixture
def settings_with_key(monkeypatch: pytest.MonkeyPatch) -> Settings:
    monkeypatch.setenv("OPENAI_API_KEY", "test-openai-key-not-real")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-4o-mini")
    monkeypatch.setenv("AI_SERVICE_ENV", "test")
    get_settings.cache_clear()
    settings = get_settings()
    _refresh_runtime(settings)
    yield settings
    get_settings.cache_clear()


@pytest.fixture
def client(settings_no_key: Settings) -> TestClient:
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


class FakeLLMService(LLMService):
    """Deterministic LLM stub used to verify endpoint wiring without calling OpenAI."""

    def __init__(self, settings: Settings, response_text: str | None = None) -> None:
        super().__init__(settings=settings)
        self.calls: List[Dict[str, Any]] = []
        self.response_text = response_text

    async def acomplete(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        history: Optional[List[dict[str, str]]] = None,
        json_mode: bool = False,
    ) -> str:
        self.require_configured()
        self.calls.append(
            {
                "system_prompt": system_prompt,
                "user_prompt": user_prompt,
                "history": history or [],
                "json_mode": json_mode,
            }
        )
        if self.response_text is not None:
            return self.response_text
        if json_mode:
            import json

            if "Deployment Risk Analyst" in system_prompt:
                return json.dumps(
                    {
                        "explanation": "The ML model scored this deployment using the provided telemetry. Policy follows the model output; this text is an explanation only.",
                        "observed_evidence": [
                            "Observed telemetry was taken from the ML feature snapshot.",
                        ],
                        "llm_hypotheses": [
                            "A large change set could increase operational blast radius if rollback is slow.",
                        ],
                        "contributing_factors": [
                            {
                                "factor": "Test failures",
                                "evidence": "test_failures from the feature snapshot",
                                "impact_direction": "increases_risk",
                                "is_observed_evidence": True,
                            }
                        ],
                        "suggested_tests": [
                            "Re-run the failing test suite and add a smoke test for changed modules.",
                        ],
                        "deployment_precautions": [
                            "Use a canary rollout and keep a one-command rollback ready.",
                        ],
                        "warnings": [],
                    }
                )

            return json.dumps(
                {
                    "answer": f"[copilot-ack] {user_prompt[:120]}",
                    "relevant_files": [],
                    "suggested_actions": ["Review project configuration"],
                    "warnings": [],
                }
            )
        return f"[foundation-ack] {user_prompt[:120]}"


@pytest.fixture
def client_with_fake_llm(settings_with_key: Settings) -> TestClient:
    fake = FakeLLMService(settings_with_key)
    original_foundation_llm = foundation_ai_service.llm
    original_copilot_llm = copilot_service.llm
    original_infra_llm = infra_generator_service.llm
    original_risk_llm = risk_explainer_service.llm
    foundation_ai_service.llm = fake
    copilot_service.llm = fake
    infra_generator_service.llm = fake
    risk_explainer_service.llm = fake

    app = create_app()
    with TestClient(app) as test_client:
        test_client.fake_llm = fake  # type: ignore[attr-defined]
        yield test_client

    foundation_ai_service.llm = original_foundation_llm
    copilot_service.llm = original_copilot_llm
    infra_generator_service.llm = original_infra_llm
    risk_explainer_service.llm = original_risk_llm


@pytest.fixture
async def async_client(settings_no_key: Settings) -> AsyncGenerator[AsyncClient, None]:
    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
