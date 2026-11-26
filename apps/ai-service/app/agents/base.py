"""Base agent interfaces for future LangGraph-powered workflows."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from app.core.logging import get_logger

logger = get_logger(__name__)


class BaseAgent(ABC):
    """Abstract agent contract used by future Copilot / healing agents."""

    name: str = "base-agent"

    @abstractmethod
    async def run(self, payload: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError


class FoundationAgent(BaseAgent):
    """
    Placeholder agent confirming the agents/ module is wired.

    Full LangGraph self-healing and investigation graphs are intentionally deferred.
    """

    name = "foundation-agent"

    async def run(self, payload: dict[str, Any]) -> dict[str, Any]:
        logger.info("foundation_agent_run keys=%s", sorted(payload.keys()))
        return {
            "agent": self.name,
            "status": "ready",
            "foundation": True,
            "message": "Agent module scaffold is online. LangGraph workflows are not enabled yet.",
            "received_keys": sorted(payload.keys()),
        }
