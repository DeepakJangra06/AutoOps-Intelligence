"""Agent scaffold tests."""

import pytest

from app.agents.base import FoundationAgent


@pytest.mark.asyncio
async def test_foundation_agent_run() -> None:
    agent = FoundationAgent()
    result = await agent.run({"project_id": "p1", "action": "inspect"})
    assert result["status"] == "ready"
    assert result["foundation"] is True
    assert result["agent"] == "foundation-agent"
    assert "project_id" in result["received_keys"]
