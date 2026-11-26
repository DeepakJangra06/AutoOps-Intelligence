"""Unit tests for the LangChain DevOps Copilot service."""

from __future__ import annotations

import json

import pytest

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.schemas.chat import ChatRequest, ProjectContextPayload
from app.services.copilot_service import CopilotService
from tests.conftest import FakeLLMService


@pytest.mark.asyncio
async def test_copilot_grounds_relevant_files_and_filters_hallucinations() -> None:
    settings = Settings(OPENAI_API_KEY="test-key", OPENAI_MODEL="gpt-4o-mini")
    fake_json = json.dumps(
        {
            "answer": "Your API uses Express with a multi-stage Dockerfile.",
            "relevant_files": ["apps/api/Dockerfile", "nonexistent/hallucinated.yaml"],
            "suggested_actions": ["Add a non-root USER instruction in Dockerfile"],
            "warnings": [],
        }
    )
    service = CopilotService(llm=FakeLLMService(settings=settings, response_text=fake_json))

    payload = ChatRequest(
        userMessage="Explain my project architecture.",
        projectId="proj_123",
        conversationId="conv_123",
        project_context=ProjectContextPayload(
            project_id="proj_123",
            project_name="autoops",
            repository_url="https://github.com/example/autoops",
            analysis_status="COMPLETED",
            detected_languages=["TypeScript"],
            detected_frameworks=["Express", "React"],
            repository_files=["apps/api/Dockerfile", "package.json"],
            context_warnings=["Raw CI logs were not available."],
        ),
    )

    res = await service.chat(payload)

    assert res.foundation is False
    assert res.conversation_id == "conv_123"
    assert res.project_id == "proj_123"
    assert res.relevant_files == ["apps/api/Dockerfile"]
    assert res.suggested_actions == ["Add a non-root USER instruction in Dockerfile"]
    assert any("nonexistent/hallucinated.yaml" in w for w in res.warnings)
    assert "Raw CI logs were not available." in res.warnings


@pytest.mark.asyncio
async def test_copilot_omits_files_when_no_project_inventory_exists() -> None:
    settings = Settings(OPENAI_API_KEY="test-key")
    fake_json = json.dumps(
        {
            "answer": "Here is general guidance.",
            "relevant_files": ["Dockerfile"],
            "suggested_actions": ["Analyze your repository first"],
            "warnings": [],
        }
    )
    service = CopilotService(llm=FakeLLMService(settings=settings, response_text=fake_json))
    res = await service.chat(ChatRequest(userMessage="Why did my Docker build fail?"))

    assert res.relevant_files == []
    assert any("no project file inventory" in w.lower() for w in res.warnings)


@pytest.mark.asyncio
async def test_copilot_requires_openai_key() -> None:
    settings = Settings(OPENAI_API_KEY="")
    service = CopilotService(llm=FakeLLMService(settings=settings))
    with pytest.raises(ConfigurationError) as exc:
        await service.chat(ChatRequest(userMessage="Explain my CI/CD pipeline"))
    assert exc.value.code == "CONFIGURATION_ERROR"
