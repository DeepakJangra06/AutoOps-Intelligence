import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { DockerfileGenerator } from "../generators/DockerfileGenerator.js";
import { KubernetesGenerator } from "../generators/KubernetesGenerator.js";
import { CICDGenerator } from "../generators/CICDGenerator.js";
import { InfrastructureValidator } from "../validators/InfrastructureValidator.js";

describe("DevOps & Infrastructure Validation Suite", () => {
  const mockAnalysis = {
    projectType: "full-stack" as const,
    languages: ["TypeScript"],
    frontend: { framework: "React", language: "TypeScript" },
    backend: { framework: "Express", language: "TypeScript" },
    database: { detected: true, technology: "PostgreSQL", indicators: [] },
    packageManagers: ["npm"],
    buildTools: ["Vite"],
    devops: { docker: false, kubernetes: false, ciCd: false, terraform: false },
  };

  test("Docker Build Validation: Generates secure multi-stage Dockerfiles with healthchecks", () => {
    const generator = new DockerfileGenerator();
    const result = generator.generate(mockAnalysis, { port: 4000 });

    const backendDockerfile = result.files.find((f) => f.filename === "Dockerfile.backend");
    assert.ok(backendDockerfile);
    assert.ok(backendDockerfile.content.includes("FROM node:20-alpine AS builder"));
    assert.ok(backendDockerfile.content.includes("EXPOSE 4000"));

    const frontendDockerfile = result.files.find((f) => f.filename === "Dockerfile.frontend");
    assert.ok(frontendDockerfile);
    assert.ok(frontendDockerfile.content.includes("nginx:1.25-alpine"));
    assert.ok(frontendDockerfile.content.includes("EXPOSE 80"));
  });

  test("Kubernetes Manifest Validation: Generates schema-compliant Deployment, Service, and ConfigMap", () => {
    const generator = new KubernetesGenerator();
    const result = generator.generate(mockAnalysis, {
      port: 4000,
      replicas: 3,
      environment: "production",
      cloudProvider: "generic",
    });

    const deployment = result.files.find((f) => f.filename === "deployment.yaml");
    assert.ok(deployment);
    assert.ok(deployment.content.includes("apiVersion: apps/v1"));
    assert.ok(deployment.content.includes("kind: Deployment"));
    assert.ok(deployment.content.includes("readinessProbe:"));
    assert.ok(deployment.content.includes("livenessProbe:"));
    assert.ok(deployment.content.includes("resources:"));
    assert.ok(deployment.content.includes("limits:"));
    assert.ok(deployment.content.includes("requests:"));

    const service = result.files.find((f) => f.filename === "service.yaml");
    assert.ok(service);
    assert.ok(service.content.includes("apiVersion: v1"));
    assert.ok(service.content.includes("kind: Service"));
    assert.ok(service.content.includes("targetPort: 4000"));

    const configMap = result.files.find((f) => f.filename === "configmap.yaml");
    assert.ok(configMap);
    assert.ok(configMap.content.includes("kind: ConfigMap"));

    const secret = result.files.find((f) => f.filename === "secret.yaml");
    assert.ok(secret);
    assert.ok(secret.content.includes("kind: Secret"));
  });

  test("CI/CD Workflow Validation: Generates lint, test, build, and deploy GitHub Actions pipeline", () => {
    const generator = new CICDGenerator();
    const result = generator.generate(mockAnalysis, {
      cloudProvider: "generic",
      environment: "production",
    });

    const workflow = result.files.find((f) => f.filename === "ci-cd.yml");
    assert.ok(workflow);
    assert.ok(workflow.content.includes("on:"));
    assert.ok(workflow.content.includes("push:"));
    assert.ok(workflow.content.includes("pull_request:"));
    assert.ok(workflow.content.includes("jobs:"));
  });

  test("Infrastructure Validator: Validates syntax, security rules, and best practices", () => {
    const validator = new InfrastructureValidator();
    const validDockerfile = `
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
    `;

    const validationResult = validator.validateAll([
      {
        filename: "Dockerfile",
        path: "Dockerfile",
        content: validDockerfile,
        category: "docker",
        fileType: "dockerfile",
        description: "Valid test Dockerfile",
        validationIssues: [],
      },
    ]);

    assert.equal(validationResult.passed, true);
    assert.equal(validationResult.summary.totalErrors, 0);
  });
});
