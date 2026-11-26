"""AI-powered Infrastructure Generation service with Dockerfile and YAML validation."""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Tuple

import yaml

from app.core.logging import get_logger, log_extra
from app.schemas.infrastructure import (
    GeneratedInfraFile,
    GenerateInfrastructureRequest,
    GenerateInfrastructureResponse,
    InfraDecision,
    InfraLLMStructuredOutput,
    InfraValidationIssue,
    InfraValidationSummary,
)
from app.services.llm_service import LLMService, llm_service

logger = get_logger(__name__)

_SYSTEM_PROMPT = """You are AutoOps Intelligence Infrastructure Architect, a senior DevOps and Kubernetes security engineer.

Your task is to generate production-safe, review-ready deployment configuration files strictly grounded in the verified repository metadata and file excerpts provided.

SUPPORTED OUTPUT FILES (generate all requested artifacts):
1. Dockerfile (`path`: "Dockerfile", `category`: "docker", `file_type`: "dockerfile")
2. Docker Compose (`path`: "docker-compose.yml", `category`: "docker", `file_type`: "yaml")
3. Kubernetes Deployment (`path`: "k8s/deployment.yaml", `category`: "kubernetes", `file_type`: "yaml")
4. Kubernetes Service (`path`: "k8s/service.yaml", `category`: "kubernetes", `file_type`: "yaml")
5. Kubernetes ConfigMap (`path`: "k8s/configmap.yaml", `category`: "kubernetes", `file_type`: "yaml")
6. Kubernetes Secret template (`path`: "k8s/secret.yaml", `category`: "kubernetes", `file_type`: "yaml")
7. GitHub Actions CI/CD workflow (`path`: ".github/workflows/ci-cd.yml", `category`: "cicd", `file_type`: "yaml")

STRICT SAFETY AND GROUNDING RULES:
1. NEVER put real credentials, API keys, passwords, tokens, or connection strings in any generated file.
   Always use placeholders such as `${DATABASE_URL}`, `${JWT_SECRET}`, `${API_KEY}`, or `CHANGE_ME_PLACEHOLDER`.
2. NEVER invent or assume ports, entrypoints, dependencies, or build/start commands without evidence from the provided metadata or file excerpts.
   If a port or start command is not explicitly present in the repository evidence, use a clearly documented placeholder (e.g. `${PORT:-8080}`) and record a warning in `warnings`.
3. Explain important configuration decisions in `decisions` (with `area`, `decision`, `evidence`, and `reason`).
4. Follow security best practices: multi-stage Docker builds where appropriate, non-root `USER`, pinned base image tags (avoid `:latest`), `HEALTHCHECK`, Kubernetes `resources.requests`/`limits`, `livenessProbe`/`readinessProbe`, and `securityContext.runAsNonRoot: true`.
5. Never trigger or recommend automatic unattended deployment; always note that human review is required before applying manifests.

OUTPUT FORMAT:
Respond with a valid JSON object matching this exact schema (no markdown fences, no extra prose):
{
  "guidance": "Concise architectural summary of the generated stack and review checklist.",
  "files": [
    {
      "filename": "Dockerfile",
      "path": "Dockerfile",
      "category": "docker",
      "file_type": "dockerfile",
      "description": "What this file does",
      "content": "Full file content as a string"
    }
  ],
  "decisions": [
    {
      "area": "Base Image / Port / Build Command / Security",
      "decision": "What was chosen",
      "evidence": "Exact file or metadata field observed",
      "reason": "Why this choice fits the repository"
    }
  ],
  "recommendations": ["Actionable recommendation for the developer before applying"],
  "warnings": ["Any missing evidence (e.g. port not found in repo) or review caveat"]
}"""

_SECRET_PATTERNS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"AKIA[0-9A-Z]{16}"), "AWS Access Key"),
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "Private Key"),
    (re.compile(r"ghp_[a-zA-Z0-9]{36}"), "GitHub Personal Access Token"),
    (re.compile(r"sk-[a-zA-Z0-9]{20,}"), "API Secret Key"),
    (re.compile(r"eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}"), "Hardcoded JWT Token"),
    (re.compile(r"postgres(?:ql)?://[^:$\s]+:[^@\s$]+@"), "Hardcoded Database Connection String"),
    (re.compile(r"(?:password|secret|token|api_key)\s*[:=]\s*['\"][^'\"${}<>]+['\"]", re.I), "Hardcoded Credential"),
)


def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, flags=re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return text


def _is_placeholder(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    v = value.strip()
    return (
        "${" in v
        or "{{" in v
        or v.startswith("<") and v.endswith(">")
        or "PLACEHOLDER" in v.upper()
        or "CHANGE_ME" in v.upper()
        or "REPLACE_ME" in v.upper()
        or v == ""
    )


def _scan_secrets(file: GeneratedInfraFile, issues: List[InfraValidationIssue]) -> None:
    for idx, line in enumerate(file.content.splitlines(), start=1):
        stripped = line.strip()
        if stripped.startswith("#") or "${" in line or "{{" in line or "TEMPLATE" in line.upper():
            continue
        for pattern, label in _SECRET_PATTERNS:
            if pattern.search(line):
                issues.append(
                    InfraValidationIssue(
                        file=file.filename,
                        severity="error",
                        code="SECURITY_LEAK_DETECTED",
                        message=f"Potential hardcoded credential detected ({label}). Replace with a placeholder.",
                        line=idx,
                    )
                )


def _validate_dockerfile(file: GeneratedInfraFile, issues: List[InfraValidationIssue]) -> None:
    lines = file.content.splitlines()
    upper_lines = [line.strip().upper() for line in lines if line.strip() and not line.strip().startswith("#")]

    if not any(line.startswith("FROM ") for line in upper_lines):
        issues.append(
            InfraValidationIssue(
                file=file.filename,
                severity="error",
                code="DOCKERFILE_NO_FROM",
                message="Dockerfile is missing a required FROM instruction.",
            )
        )

    for idx, line in enumerate(lines, start=1):
        s = line.strip()
        if s.upper().startswith("FROM ") and ":LATEST" in s.upper():
            issues.append(
                InfraValidationIssue(
                    file=file.filename,
                    severity="warning",
                    code="DOCKERFILE_LATEST_TAG",
                    message="Base image uses ':latest' tag. Pin a specific version tag for reproducible builds.",
                    line=idx,
                )
            )

    if not any(line.startswith("USER ") for line in upper_lines):
        issues.append(
            InfraValidationIssue(
                file=file.filename,
                severity="warning",
                code="DOCKERFILE_ROOT_USER",
                message="Dockerfile does not specify a non-root USER instruction.",
            )
        )

    if not any(line.startswith("HEALTHCHECK ") for line in upper_lines):
        issues.append(
            InfraValidationIssue(
                file=file.filename,
                severity="warning",
                code="DOCKERFILE_NO_HEALTHCHECK",
                message="Consider adding a HEALTHCHECK instruction for container readiness monitoring.",
            )
        )


def _validate_yaml(file: GeneratedInfraFile, issues: List[InfraValidationIssue]) -> None:
    try:
        docs = [doc for doc in yaml.safe_load_all(file.content) if doc is not None]
    except yaml.YAMLError as exc:
        line_num = None
        mark = getattr(exc, "problem_mark", None)
        if mark is not None:
            line_num = mark.line + 1
        issues.append(
            InfraValidationIssue(
                file=file.filename,
                severity="error",
                code="YAML_SYNTAX_ERROR",
                message=f"Invalid YAML syntax: {exc}",
                line=line_num,
            )
        )
        return

    if not docs:
        issues.append(
            InfraValidationIssue(
                file=file.filename,
                severity="error",
                code="YAML_EMPTY",
                message="YAML file is empty.",
            )
        )
        return

    path_lower = file.path.lower()
    if "docker-compose" in path_lower:
        doc = docs[0]
        if not isinstance(doc, dict) or "services" not in doc or not isinstance(doc.get("services"), dict):
            issues.append(
                InfraValidationIssue(
                    file=file.filename,
                    severity="error",
                    code="COMPOSE_MISSING_SERVICES",
                    message="docker-compose.yml must define a 'services' mapping.",
                )
            )
        return

    if file.category == "kubernetes" or "k8s" in path_lower:
        for doc in docs:
            if not isinstance(doc, dict):
                issues.append(
                    InfraValidationIssue(
                        file=file.filename,
                        severity="error",
                        code="K8S_INVALID_DOCUMENT",
                        message="Kubernetes manifest must be a YAML object.",
                    )
                )
                continue
            for required_key in ("apiVersion", "kind", "metadata"):
                if required_key not in doc:
                    issues.append(
                        InfraValidationIssue(
                            file=file.filename,
                            severity="error",
                            code="K8S_MISSING_FIELD",
                            message=f"Kubernetes manifest is missing required '{required_key}' field.",
                        )
                    )
            kind = str(doc.get("kind", "")).lower()
            if kind == "secret":
                for section in ("stringData", "data"):
                    sec_map = doc.get(section)
                    if isinstance(sec_map, dict):
                        for key, val in sec_map.items():
                            if not _is_placeholder(val):
                                issues.append(
                                    InfraValidationIssue(
                                        file=file.filename,
                                        severity="error",
                                        code="K8S_SECRET_NON_PLACEHOLDER",
                                        message=f"Secret key '{key}' must use a placeholder (e.g. '${{{key}}}'), not a literal value.",
                                    )
                                )
            if kind == "deployment":
                spec = doc.get("spec", {})
                template_spec = (spec.get("template") or {}).get("spec") if isinstance(spec, dict) else {}
                containers = template_spec.get("containers") if isinstance(template_spec, dict) else []
                if isinstance(containers, list) and containers:
                    c0 = containers[0] if isinstance(containers[0], dict) else {}
                    if "resources" not in c0:
                        issues.append(
                            InfraValidationIssue(
                                file=file.filename,
                                severity="warning",
                                code="K8S_MISSING_RESOURCES",
                                message="Container is missing resource requests/limits.",
                            )
                        )
                    if "livenessProbe" not in c0 or "readinessProbe" not in c0:
                        issues.append(
                            InfraValidationIssue(
                                file=file.filename,
                                severity="warning",
                                code="K8S_MISSING_PROBES",
                                message="Container should define both livenessProbe and readinessProbe.",
                            )
                        )
        return

    if file.category == "cicd" or ".github/workflows" in path_lower:
        doc = docs[0]
        if not isinstance(doc, dict):
            return
        # PyYAML parses unquoted `on:` as boolean True
        has_on = "on" in doc or True in doc
        if not has_on or "jobs" not in doc:
            issues.append(
                InfraValidationIssue(
                    file=file.filename,
                    severity="error",
                    code="CICD_MISSING_TRIGGER_OR_JOBS",
                    message="GitHub Actions workflow must define 'on' triggers and 'jobs'.",
                )
            )


def validate_infra_files(
    files: List[GeneratedInfraFile],
) -> Tuple[List[GeneratedInfraFile], bool, InfraValidationSummary]:
    """Validate all generated Dockerfiles and YAML manifests."""
    validated: List[GeneratedInfraFile] = []
    total_errors = 0
    total_warnings = 0

    for f in files:
        issues: List[InfraValidationIssue] = []
        _scan_secrets(f, issues)

        if f.file_type == "dockerfile" or f.filename.lower().startswith("dockerfile"):
            _validate_dockerfile(f, issues)
        elif f.file_type == "yaml" or f.path.lower().endswith((".yml", ".yaml")):
            _validate_yaml(f, issues)

        for issue in issues:
            if issue.severity == "error":
                total_errors += 1
            else:
                total_warnings += 1

        validated.append(f.model_copy(update={"validation_issues": issues}))

    score = max(0, 100 - (total_errors * 25 + total_warnings * 5))
    summary = InfraValidationSummary(
        total_files=len(validated),
        total_errors=total_errors,
        total_warnings=total_warnings,
        score=score,
    )
    return validated, total_errors == 0, summary


def _build_user_prompt(payload: GenerateInfrastructureRequest) -> str:
    metadata: Dict[str, Any] = {
        "project_name": payload.project_name,
        "repository_url": payload.repository_url,
        "environment": payload.environment,
        "requested_artifacts": payload.include,
        "stack": payload.stack,
        "detected_languages": payload.detected_languages,
        "detected_frameworks": payload.detected_frameworks,
        "detected_technologies": payload.detected_technologies,
        "verified_dependencies": payload.dependencies[:60],
        "verified_ports": payload.detected_ports,
        "verified_build_commands": payload.build_commands,
        "verified_start_commands": payload.start_commands,
        "options": payload.options or {},
    }
    sections = [f"VERIFIED_REPOSITORY_METADATA:\n{json.dumps(metadata, indent=2)}"]

    if payload.structured_analysis:
        sections.append(
            f"STRUCTURED_ANALYSIS:\n{json.dumps(payload.structured_analysis, indent=2)}"
        )

    if payload.file_excerpts:
        blocks = [
            f"--- REPO FILE: {excerpt.path} ---\n{excerpt.content}"
            for excerpt in payload.file_excerpts[:8]
        ]
        sections.append("VERIFIED_FILE_EXCERPTS:\n" + "\n\n".join(blocks))
    else:
        sections.append(
            "VERIFIED_FILE_EXCERPTS: None provided. Do not guess unverified ports or commands; "
            "use placeholders and record warnings."
        )

    if payload.requirements:
        sections.append(f"USER_REQUIREMENTS:\n{payload.requirements}")

    sections.append(
        "Generate the requested deployment configuration files in the exact JSON schema."
    )
    return "\n\n".join(sections)


class InfraGeneratorService:
    """Generates and validates deployment manifests from verified repository evidence."""

    def __init__(self, llm: LLMService | None = None) -> None:
        self.llm = llm or llm_service

    async def generate(
        self,
        payload: GenerateInfrastructureRequest,
    ) -> GenerateInfrastructureResponse:
        logger.info(
            "ai_infra_generate_start",
            extra=log_extra(
                project_name=payload.project_name,
                environment=payload.environment,
                artifacts=payload.include,
                excerpts=len(payload.file_excerpts),
            ),
        )

        user_prompt = _build_user_prompt(payload)
        raw_output = await self.llm.acomplete(
            system_prompt=_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_mode=True,
        )

        parsed = self._parse_output(raw_output)
        validated_files, passed, summary = validate_infra_files(parsed.files)

        warnings = list(parsed.warnings)
        if not payload.detected_ports and not payload.file_excerpts:
            warnings.append(
                "No container ports or repository file excerpts were verified; review placeholder ports before applying."
            )
        if not passed:
            warnings.append(
                f"Validation detected {summary.total_errors} error(s). Resolve flagged issues before applying manifests."
            )

        logger.info(
            "ai_infra_generate_complete",
            extra=log_extra(
                project_name=payload.project_name,
                files_count=len(validated_files),
                validation_passed=passed,
                score=summary.score,
            ),
        )

        return GenerateInfrastructureResponse(
            project_name=payload.project_name,
            guidance=parsed.guidance or "Generated infrastructure configurations require review before applying.",
            files=validated_files,
            decisions=parsed.decisions,
            recommendations=parsed.recommendations,
            warnings=list(dict.fromkeys(w.strip() for w in warnings if w.strip())),
            validation_passed=passed,
            validation_summary=summary,
            review_required=True,
            auto_deploy_blocked=True,
            artifacts_requested=list(payload.include),
            model=self.llm.model_name,
            foundation=False,
        )

    def _parse_output(self, raw_output: str) -> InfraLLMStructuredOutput:
        cleaned = _strip_json_fences(raw_output)
        try:
            data = json.loads(cleaned)
            if isinstance(data, dict):
                return InfraLLMStructuredOutput.model_validate(data)
        except Exception:  # noqa: BLE001
            pass

        return InfraLLMStructuredOutput(
            guidance=raw_output.strip(),
            files=[],
            decisions=[],
            recommendations=[],
            warnings=["LLM response did not match structured JSON schema; no files were emitted."],
        )


infra_generator_service = InfraGeneratorService()
