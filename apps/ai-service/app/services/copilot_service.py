"""LangChain-powered DevOps Copilot conversational service."""

from __future__ import annotations

import json
import re
from typing import List, Optional, Set

from app.core.logging import get_logger, log_extra
from app.schemas.chat import (
    ChatRequest,
    ChatResponse,
    CopilotStructuredOutput,
    ProjectContextPayload,
)
from app.services.llm_service import LLMService, llm_service
from app.schemas.rag import RetrievedChunk

logger = get_logger(__name__)

_SYSTEM_PROMPT = """You are AutoOps Intelligence DevOps Copilot, a senior DevOps architect, SRE, and full-stack platform engineer.

Your job is to answer technical DevOps questions about the user's connected repository and AutoOps platform state using ONLY verified context provided in the prompt.

STRICT GROUNDING RULES:
1. NEVER fabricate repository file paths, Dockerfile instructions, Kubernetes manifests, CI/CD workflow jobs, logs, error messages, metrics, or deployment statuses that are not explicitly present in the provided context.
2. If the user asks about something missing from context (e.g., repository not analyzed yet, no failed builds/deployments recorded, raw build logs unavailable, or specific config files not fetched), state clearly what is missing in `answer` and add a concise note in `warnings`.
3. Only include paths in `relevant_files` that explicitly appear in `KNOWN_FILES` (repository files or generated infrastructure files provided in the context). If no files are in context, return an empty list `[]`.
4. Provide concrete, practical `suggested_actions` grounded in the detected stack, infrastructure validation issues, or deployment history. Do not advise destructive production actions without review.
5. Format `answer` in clean Markdown with fenced code blocks (with language tags like ```yaml, ```dockerfile, ```bash) when showing snippets or commands.

OUTPUT FORMAT:
Respond with a valid JSON object matching this exact schema (no extra keys, no surrounding prose):
{
  "answer": "Markdown-formatted technical answer grounded in the provided context.",
  "relevant_files": ["path/from/known/files"],
  "suggested_actions": ["Actionable next step 1"],
  "warnings": ["Any missing context, unanalyzed repo notice, or risk caveat"]
}"""


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, flags=re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return text


def _collect_known_files(ctx: ProjectContextPayload | None) -> List[str]:
    if not ctx:
        return []
    ordered: List[str] = []
    seen: Set[str] = set()
    for path in (
        list(ctx.repository_files)
        + list(ctx.generated_infrastructure_files)
        + [snippet.path for snippet in ctx.file_excerpts]
    ):
        clean = path.strip()
        if clean and clean not in seen:
            seen.add(clean)
            ordered.append(clean)
    return ordered


def _build_context_block(payload: ChatRequest, known_files: List[str]) -> str:
    sections: List[str] = []
    ctx = payload.project_context

    if ctx:
        sections.append(
            "PROJECT_METADATA:\n"
            + json.dumps(
                {
                    "project_id": ctx.project_id or payload.project_id,
                    "project_name": ctx.project_name,
                    "repository_url": ctx.repository_url,
                    "analysis_status": ctx.analysis_status,
                    "detected_languages": ctx.detected_languages,
                    "detected_frameworks": ctx.detected_frameworks,
                    "detected_technologies": ctx.detected_technologies,
                },
                indent=2,
            )
        )
        if ctx.structured_analysis:
            sections.append(
                "STRUCTURED_ANALYSIS:\n" + json.dumps(ctx.structured_analysis, indent=2)
            )
        if known_files:
            sections.append("KNOWN_FILES (only cite paths from this list):\n" + "\n".join(f"- {p}" for p in known_files[:120]))
        else:
            sections.append("KNOWN_FILES: [] (no repository or generated files available in context)")

        if ctx.infrastructure_validation_issues:
            sections.append(
                "INFRASTRUCTURE_VALIDATION_ISSUES:\n"
                + "\n".join(f"- {issue}" for issue in ctx.infrastructure_validation_issues[:30])
            )

        if ctx.recent_deployments:
            sections.append(
                "RECENT_DEPLOYMENTS:\n"
                + json.dumps([d.model_dump() for d in ctx.recent_deployments[:10]], indent=2)
            )

        if ctx.health_summary:
            sections.append("HEALTH_SUMMARY:\n" + json.dumps(ctx.health_summary, indent=2))

        if ctx.file_excerpts:
            excerpt_blocks = []
            for snippet in ctx.file_excerpts[:6]:
                excerpt_blocks.append(
                    f"--- FILE ({snippet.source}): {snippet.path} ---\n{snippet.content}"
                )
            sections.append("FILE_EXCERPTS:\n" + "\n\n".join(excerpt_blocks))

        if ctx.context_warnings:
            sections.append(
                "CONTEXT_LIMITATIONS:\n" + "\n".join(f"- {w}" for w in ctx.context_warnings)
            )

    if payload.context:
        sections.append(f"ADDITIONAL_CONTEXT:\n{payload.context}")

    if not sections:
        sections.append(
            "NO_PROJECT_CONTEXT_ATTACHED: No repository, deployment, or infrastructure context was attached. "
            "Answer general DevOps best-practice questions and note that no specific project data is loaded."
        )

    return "\n\n".join(sections)


def _build_rag_context_block(rag_chunks: List[RetrievedChunk]) -> str:
    """Build a RAG_CONTEXT section from retrieved vector-store chunks."""
    if not rag_chunks:
        return ""
    lines = [
        "RAG_CONTEXT (semantically retrieved from indexed repository — treat as verified source):"
    ]
    for chunk in rag_chunks[:8]:  # cap at 8 chunks to stay within context window
        score_pct = round(chunk.score * 100)
        lines.append(
            f"\n--- [{chunk.file_path}] (relevance: {score_pct}%) ---\n{chunk.content}"
        )
    return "\n".join(lines)


def _ground_relevant_files(
    candidates: List[str],
    known_files: List[str],
    warnings: List[str],
) -> List[str]:
    if not known_files:
        if candidates:
            warnings.append(
                "Omitted unverified file references because no project file inventory was provided."
            )
        return []

    known_set = set(known_files)
    grounded: List[str] = []
    unverified: List[str] = []

    for candidate in candidates:
        clean = candidate.strip()
        if not clean:
            continue
        if clean in known_set:
            if clean not in grounded:
                grounded.append(clean)
            continue
        # Match unique suffix/basename if LLM shortened a known path
        matches = [k for k in known_files if k.endswith(f"/{clean}") or k == clean]
        if len(matches) == 1:
            if matches[0] not in grounded:
                grounded.append(matches[0])
        else:
            unverified.append(clean)

    if unverified:
        warnings.append(
            f"Filtered unverified file reference(s) not found in project context: {', '.join(unverified[:5])}"
        )

    return grounded


def _dedupe_strings(items: List[str]) -> List[str]:
    seen: Set[str] = set()
    result: List[str] = []
    for item in items:
        clean = item.strip()
        if clean and clean not in seen:
            seen.add(clean)
            result.append(clean)
    return result


class CopilotService:
    """LangChain-backed DevOps Copilot service with strict context grounding."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    async def chat(
        self,
        payload: ChatRequest,
        rag_chunks: Optional[List[RetrievedChunk]] = None,
    ) -> ChatResponse:
        user_message = payload.message or ""
        known_files = _collect_known_files(payload.project_context)
        context_block = _build_context_block(payload, known_files)

        # Augment with RAG context when available
        rag_block = _build_rag_context_block(rag_chunks or [])
        if rag_block:
            context_block = f"{context_block}\n\n{rag_block}"
            # Add RAG file paths to known_files so grounding doesn't strip them
            for chunk in (rag_chunks or []):
                if chunk.file_path and chunk.file_path not in known_files:
                    known_files.append(chunk.file_path)

        logger.info(
            "copilot_chat_start",
            extra=log_extra(
                project_id=payload.project_id,
                conversation_id=payload.conversation_id,
                known_files_count=len(known_files),
                rag_chunks=len(rag_chunks or []),
                history_length=len(payload.conversation_history),
            ),
        )

        user_prompt = f"{context_block}\n\nDEVELOPER_QUESTION:\n{user_message}"
        history = [
            {"role": msg.role, "content": msg.content}
            for msg in payload.conversation_history[-12:]
        ]

        raw_output = await self.llm.acomplete(
            system_prompt=_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            history=history,
            json_mode=True,
        )

        parsed = self._parse_structured_response(raw_output)
        warnings = list(parsed.warnings)
        if payload.project_context and payload.project_context.context_warnings:
            warnings.extend(payload.project_context.context_warnings)

        relevant_files = _ground_relevant_files(parsed.relevant_files, known_files, warnings)
        suggested_actions = _dedupe_strings(parsed.suggested_actions)
        deduped_warnings = _dedupe_strings(warnings)

        logger.info(
            "copilot_chat_complete",
            extra=log_extra(
                project_id=payload.project_id,
                conversation_id=payload.conversation_id,
                relevant_files_count=len(relevant_files),
                suggested_actions_count=len(suggested_actions),
                warnings_count=len(deduped_warnings),
            ),
        )

        return ChatResponse(
            answer=parsed.answer,
            reply=parsed.answer,
            relevant_files=relevant_files,
            suggested_actions=suggested_actions,
            warnings=deduped_warnings,
            model=self.llm.model_name,
            conversation_id=payload.conversation_id,
            project_id=payload.project_id,
            foundation=False,
        )

    def _parse_structured_response(self, raw_output: str) -> CopilotStructuredOutput:
        cleaned = _strip_json_fences(raw_output)
        try:
            data = json.loads(cleaned)
            if isinstance(data, dict) and "answer" in data:
                return CopilotStructuredOutput.model_validate(data)
        except Exception:  # noqa: BLE001 — handle non-JSON fallback gracefully
            pass

        return CopilotStructuredOutput(
            answer=raw_output.strip(),
            relevant_files=[],
            suggested_actions=[],
            warnings=[],
        )


copilot_service = CopilotService()
