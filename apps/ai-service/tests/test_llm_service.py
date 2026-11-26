"""LLM service configuration tests."""

import pytest

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.services.llm_service import LLMService


def test_require_configured_raises_without_key() -> None:
    settings = Settings(OPENAI_API_KEY="")
    service = LLMService(settings=settings)
    with pytest.raises(ConfigurationError) as exc:
        service.require_configured()
    assert exc.value.code == "CONFIGURATION_ERROR"


def test_build_messages_roles() -> None:
    settings = Settings(OPENAI_API_KEY="x")
    service = LLMService(settings=settings)
    messages = service.build_messages(
        system_prompt="sys",
        user_prompt="hello",
        history=[
            {"role": "user", "content": "prior"},
            {"role": "assistant", "content": "answer"},
        ],
    )
    assert len(messages) == 4


def test_get_model_config_excludes_secret() -> None:
    settings = Settings(OPENAI_API_KEY="sk-secret", OPENAI_MODEL="gpt-4o-mini", OPENAI_TEMPERATURE=0.3)
    service = LLMService(settings=settings)
    cfg = service.get_model_config()
    assert cfg["provider"] == "openai"
    assert cfg["model"] == "gpt-4o-mini"
    assert cfg["temperature"] == 0.3
    assert cfg["configured"] is True
    assert "sk-secret" not in str(cfg)
