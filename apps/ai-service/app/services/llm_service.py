"""Configurable LLM provider service (OpenAI via LangChain)."""

from __future__ import annotations

from typing import List, Optional

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from app.core.config import Settings, get_settings
from app.core.exceptions import ConfigurationError, LLMProviderError
from app.core.logging import get_logger

logger = get_logger(__name__)


class LLMService:
    """Wraps LangChain ChatOpenAI with config validation and structured errors."""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()
        self._client: Optional[ChatOpenAI] = None

    @property
    def model_name(self) -> str:
        return self.settings.openai_model

    @property
    def is_configured(self) -> bool:
        return self.settings.openai_configured

    def require_configured(self) -> None:
        if not self.is_configured:
            raise ConfigurationError(
                "OPENAI_API_KEY is not configured. Set it in the environment or apps/ai-service/.env "
                "before calling LLM-backed endpoints.",
                details={"required_env": "OPENAI_API_KEY", "provider": "openai"},
            )

    def get_model_config(self) -> dict[str, object]:
        """Return active non-secret LLM configuration parameters."""
        return {
            "provider": "openai",
            "model": self.settings.openai_model,
            "temperature": self.settings.openai_temperature,
            "max_tokens": self.settings.openai_max_tokens,
            "timeout_seconds": self.settings.openai_timeout_seconds,
            "max_retries": self.settings.openai_max_retries,
            "configured": self.is_configured,
        }

    def get_client(self) -> ChatOpenAI:
        self.require_configured()
        if self._client is None:
            self._client = ChatOpenAI(
                api_key=self.settings.openai_api_key,
                model=self.settings.openai_model,
                temperature=self.settings.openai_temperature,
                max_tokens=self.settings.openai_max_tokens,
                timeout=self.settings.openai_timeout_seconds,
                max_retries=self.settings.openai_max_retries,
            )
            logger.info(
                "llm_client_initialized model=%s temperature=%s",
                self.settings.openai_model,
                self.settings.openai_temperature,
            )
        return self._client

    def build_messages(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        history: Optional[List[dict[str, str]]] = None,
    ) -> List[BaseMessage]:
        messages: List[BaseMessage] = [SystemMessage(content=system_prompt)]
        for item in history or []:
            role = item.get("role", "user")
            content = item.get("content", "")
            if not content:
                continue
            if role == "assistant":
                messages.append(AIMessage(content=content))
            elif role == "system":
                messages.append(SystemMessage(content=content))
            else:
                messages.append(HumanMessage(content=content))
        messages.append(HumanMessage(content=user_prompt))
        return messages

    async def acomplete(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        history: Optional[List[dict[str, str]]] = None,
        json_mode: bool = False,
    ) -> str:
        """Invoke the LLM asynchronously with optional OpenAI JSON object mode."""
        client = self.get_client()
        runnable = (
            client.bind(response_format={"type": "json_object"})
            if json_mode
            else client
        )
        messages = self.build_messages(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            history=history,
        )
        try:
            result = await runnable.ainvoke(messages)
        except ConfigurationError:
            raise
        except Exception as exc:  # noqa: BLE001 — map provider failures to typed errors
            logger.exception("llm_provider_failure")
            raise LLMProviderError(
                "OpenAI provider request failed",
                details={"reason": str(exc)},
            ) from exc

        content = getattr(result, "content", None)
        if not isinstance(content, str) or not content.strip():
            raise LLMProviderError("OpenAI provider returned an empty response")
        return content.strip()


llm_service = LLMService()
