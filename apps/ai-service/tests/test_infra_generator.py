"""Tests for AI Infrastructure Generation service and Dockerfile/YAML validators."""

from __future__ import annotations

import json

import pytest

from app.core.config import Settings
from app.core.exceptions import ConfigurationError
from app.schemas.infrastructure import (
    GeneratedInfraFile,
    GenerateInfrastructureRequest,
    RepoFileExcerpt,
)
from app.services.infra_generator_service import (
    InfraGeneratorService,
    validate_infra_files,
)
from tests.conftest import FakeLLMService


def _valid_seven_files_payload() -> str:
    return json.dumps(
        {
            "guidance": "Multi-stage Node.js + Express setup grounded in package.json.",
            "files": [
                {
                    "filename": "Dockerfile",
                    "path": "Dockerfile",
                    "category": "docker",
                    "file_type": "dockerfile",
                    "description": "Multi-stage Node.js Dockerfile",
                    "content": (
                        "FROM node:20-alpine AS builder\n"
                        "WORKDIR /app\n"
                        "COPY package*.json ./\n"
                        "RUN npm ci\n"
                        "COPY . .\n"
                        "RUN npm run build\n"
                        "FROM node:20-alpine\n"
                        "WORKDIR /app\n"
                        "RUN addgroup -S app && adduser -S app -G app\n"
                        "USER app\n"
                        "EXPOSE 4000\n"
                        "HEALTHCHECK CMD wget -qO- http://localhost:4000/health || exit 1\n"
                        'CMD ["node", "dist/index.js"]\n'
                    ),
                },
                {
                    "filename": "docker-compose.yml",
                    "path": "docker-compose.yml",
                    "category": "docker",
                    "file_type": "yaml",
                    "description": "Local compose stack",
                    "content": (
                        "services:\n"
                        "  api:\n"
                        "    build: .\n"
                        "    ports:\n"
                        '      - "4000:4000"\n'
                        "    environment:\n"
                        "      DATABASE_URL: ${DATABASE_URL}\n"
                    ),
                },
                {
                    "filename": "deployment.yaml",
                    "path": "k8s/deployment.yaml",
                    "category": "kubernetes",
                    "file_type": "yaml",
                    "description": "Kubernetes Deployment",
                    "content": (
                        "apiVersion: apps/v1\n"
                        "kind: Deployment\n"
                        "metadata:\n"
                        "  name: payments-api\n"
                        "spec:\n"
                        "  replicas: 2\n"
                        "  template:\n"
                        "    spec:\n"
                        "      containers:\n"
                        "        - name: payments-api\n"
                        "          image: ${DOCKER_REGISTRY}/payments-api:1.0.0\n"
                        "          ports:\n"
                        "            - containerPort: 4000\n"
                        "          resources:\n"
                        "            requests:\n"
                        "              cpu: 100m\n"
                        "              memory: 128Mi\n"
                        "            limits:\n"
                        "              cpu: 500m\n"
                        "              memory: 512Mi\n"
                        "          livenessProbe:\n"
                        "            httpGet:\n"
                        "              path: /health\n"
                        "              port: 4000\n"
                        "          readinessProbe:\n"
                        "            httpGet:\n"
                        "              path: /health\n"
                        "              port: 4000\n"
                    ),
                },
                {
                    "filename": "service.yaml",
                    "path": "k8s/service.yaml",
                    "category": "kubernetes",
                    "file_type": "yaml",
                    "description": "Kubernetes Service",
                    "content": (
                        "apiVersion: v1\n"
                        "kind: Service\n"
                        "metadata:\n"
                        "  name: payments-api\n"
                        "spec:\n"
                        "  type: ClusterIP\n"
                        "  ports:\n"
                        "    - port: 80\n"
                        "      targetPort: 4000\n"
                    ),
                },
                {
                    "filename": "configmap.yaml",
                    "path": "k8s/configmap.yaml",
                    "category": "kubernetes",
                    "file_type": "yaml",
                    "description": "Kubernetes ConfigMap",
                    "content": (
                        "apiVersion: v1\n"
                        "kind: ConfigMap\n"
                        "metadata:\n"
                        "  name: payments-api-config\n"
                        "data:\n"
                        '  PORT: "4000"\n'
                    ),
                },
                {
                    "filename": "secret.yaml",
                    "path": "k8s/secret.yaml",
                    "category": "kubernetes",
                    "file_type": "yaml",
                    "description": "Kubernetes Secret template",
                    "content": (
                        "apiVersion: v1\n"
                        "kind: Secret\n"
                        "metadata:\n"
                        "  name: payments-api-secret\n"
                        "type: Opaque\n"
                        "stringData:\n"
                        '  DATABASE_URL: "${DATABASE_URL}"\n'
                        '  JWT_SECRET: "${JWT_SECRET}"\n'
                    ),
                },
                {
                    "filename": "ci-cd.yml",
                    "path": ".github/workflows/ci-cd.yml",
                    "category": "cicd",
                    "file_type": "yaml",
                    "description": "GitHub Actions CI/CD workflow",
                    "content": (
                        "name: CI/CD\n"
                        "on:\n"
                        "  push:\n"
                        "    branches: [main]\n"
                        "jobs:\n"
                        "  build:\n"
                        "    runs-on: ubuntu-latest\n"
                        "    steps:\n"
                        "      - uses: actions/checkout@v4\n"
                        "      - run: npm ci && npm run build\n"
                    ),
                },
            ],
            "decisions": [
                {
                    "area": "Port",
                    "decision": "Exposed port 4000",
                    "evidence": "package.json / src/index.ts",
                    "reason": "API listens on port 4000",
                }
            ],
            "recommendations": ["Review resource limits before production rollout."],
            "warnings": [],
        }
    )


@pytest.mark.asyncio
async def test_infra_generator_produces_validated_seven_files(settings_with_key: Settings) -> None:
    fake_llm = FakeLLMService(settings_with_key, response_text=_valid_seven_files_payload())
    service = InfraGeneratorService(llm=fake_llm)

    resp = await service.generate(
        GenerateInfrastructureRequest(
            project_name="payments-api",
            repository_url="https://github.com/org/payments-api",
            environment="production",
            detected_languages=["TypeScript"],
            detected_frameworks=["Express"],
            dependencies=["express", "prisma"],
            detected_ports=[4000],
            build_commands=["npm run build"],
            start_commands=["node dist/index.js"],
            file_excerpts=[RepoFileExcerpt(path="package.json", content='{"scripts":{"build":"tsc"}}')],
        )
    )

    assert resp.foundation is False
    assert resp.review_required is True
    assert resp.auto_deploy_blocked is True
    assert resp.validation_passed is True
    assert resp.validation_summary.total_files == 7
    assert resp.validation_summary.total_errors == 0
    assert resp.validation_summary.score == 100
    assert {f.path for f in resp.files} == {
        "Dockerfile",
        "docker-compose.yml",
        "k8s/deployment.yaml",
        "k8s/service.yaml",
        "k8s/configmap.yaml",
        "k8s/secret.yaml",
        ".github/workflows/ci-cd.yml",
    }
    assert len(resp.decisions) == 1
    assert "4000" in fake_llm.calls[0]["user_prompt"]


@pytest.mark.asyncio
async def test_infra_generator_requires_openai_key(settings_no_key: Settings) -> None:
    service = InfraGeneratorService(llm=FakeLLMService(settings_no_key))
    with pytest.raises(ConfigurationError):
        await service.generate(GenerateInfrastructureRequest(project_name="payments-api"))


def test_validator_flags_invalid_yaml_secret_leak_and_bad_k8s_secret() -> None:
    files = [
        GeneratedInfraFile(
            filename="Dockerfile",
            path="Dockerfile",
            category="docker",
            file_type="dockerfile",
            content="FROM node:latest\nENV AWS_KEY=AKIA1234567890123456\n",
        ),
        GeneratedInfraFile(
            filename="deployment.yaml",
            path="k8s/deployment.yaml",
            category="kubernetes",
            file_type="yaml",
            content="kind: Deployment\n  bad_indent: [unclosed\n",
        ),
        GeneratedInfraFile(
            filename="secret.yaml",
            path="k8s/secret.yaml",
            category="kubernetes",
            file_type="yaml",
            content=(
                "apiVersion: v1\n"
                "kind: Secret\n"
                "metadata:\n"
                "  name: app-secret\n"
                "stringData:\n"
                '  DB_PASS: "super_real_password_123"\n'
            ),
        ),
    ]

    validated, passed, summary = validate_infra_files(files)
    assert passed is False
    assert summary.total_errors >= 3

    docker_codes = {i.code for i in validated[0].validation_issues}
    assert "SECURITY_LEAK_DETECTED" in docker_codes
    assert "DOCKERFILE_LATEST_TAG" in docker_codes
    assert "DOCKERFILE_ROOT_USER" in docker_codes

    deploy_codes = {i.code for i in validated[1].validation_issues}
    assert "YAML_SYNTAX_ERROR" in deploy_codes

    secret_codes = {i.code for i in validated[2].validation_issues}
    assert "K8S_SECRET_NON_PLACEHOLDER" in secret_codes
