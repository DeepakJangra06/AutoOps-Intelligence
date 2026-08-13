import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { DockerfileGenerator } from "../generators/DockerfileGenerator.js";
import { KubernetesGenerator } from "../generators/KubernetesGenerator.js";
import { CICDGenerator } from "../generators/CICDGenerator.js";
import { TerraformGenerator } from "../generators/TerraformGenerator.js";
import { InfrastructureValidator } from "../validators/InfrastructureValidator.js";
import type { StructuredAnalysisResult } from "@autoops/shared-types";

describe("Infrastructure Generation Engine", () => {
  const mockFullStackAnalysis: StructuredAnalysisResult = {
    projectType: "full-stack",
    languages: ["TypeScript", "JavaScript"],
    frontend: { framework: "React", language: "TypeScript" },
    backend: { framework: "Express", language: "TypeScript" },
    database: { detected: true, technology: "PostgreSQL", indicators: [] },
    packageManagers: ["npm"],
    buildTools: ["Vite"],
    devops: { docker: false, kubernetes: false, ciCd: false, terraform: false },
  };

  const mockPythonAnalysis: StructuredAnalysisResult = {
    projectType: "backend",
    languages: ["Python"],
    frontend: { framework: null, language: null },
    backend: { framework: "FastAPI", language: "Python" },
    database: { detected: true, technology: "PostgreSQL", indicators: [] },
    packageManagers: ["pip"],
    buildTools: [],
    devops: { docker: false, kubernetes: false, ciCd: false, terraform: false },
  };

  const mockJavaAnalysis: StructuredAnalysisResult = {
    projectType: "backend",
    languages: ["Java"],
    frontend: { framework: null, language: null },
    backend: { framework: "Spring Boot", language: "Java" },
    database: { detected: true, technology: "MySQL", indicators: [] },
    packageManagers: ["Maven"],
    buildTools: ["Maven"],
    devops: { docker: false, kubernetes: false, ciCd: false, terraform: false },
  };

  test("DockerfileGenerator generates multi-stage frontend & backend Dockerfiles for React + Node.js", () => {
    const generator = new DockerfileGenerator();
    const result = generator.generate(mockFullStackAnalysis, { port: 4000 });

    assert.equal(result.files.length, 3);
    const filenames = result.files.map((f) => f.filename);
    assert.ok(filenames.includes("Dockerfile.frontend"));
    assert.ok(filenames.includes("Dockerfile.backend"));
    assert.ok(filenames.includes("docker-compose.yml"));

    const frontendFile = result.files.find((f) => f.filename === "Dockerfile.frontend")!;
    assert.ok(frontendFile.content.includes("nginx:1.25-alpine"));

    const composeFile = result.files.find((f) => f.filename === "docker-compose.yml")!;
    assert.ok(composeFile.content.includes("postgres"));
  });

  test("DockerfileGenerator creates Python Dockerfile with non-root appuser for FastAPI", () => {
    const generator = new DockerfileGenerator();
    const result = generator.generate(mockPythonAnalysis, { port: 8000 });

    const dockerfile = result.files.find((f) => f.filename === "Dockerfile")!;
    assert.ok(dockerfile.content.includes("python:3.11-slim"));
    assert.ok(dockerfile.content.includes("appuser"));
    assert.ok(dockerfile.content.includes("uvicorn"));
    assert.ok(dockerfile.content.includes("app.main:app"));
  });

  test("DockerfileGenerator creates Java Maven multi-stage Dockerfile for Spring Boot", () => {
    const generator = new DockerfileGenerator();
    const result = generator.generate(mockJavaAnalysis, { port: 8080 });

    const dockerfile = result.files.find((f) => f.filename === "Dockerfile")!;
    assert.ok(dockerfile.content.includes("maven:3.9-eclipse-temurin-17"));
    assert.ok(dockerfile.content.includes("eclipse-temurin:17-jre-alpine"));
  });

  test("KubernetesGenerator generates deployment, service, configmap, and secret templates", () => {
    const generator = new KubernetesGenerator();
    const result = generator.generate(mockFullStackAnalysis, { port: 3000 });

    assert.equal(result.files.length, 4);
    const filenames = result.files.map((f) => f.filename);
    assert.ok(filenames.includes("deployment.yaml"));
    assert.ok(filenames.includes("service.yaml"));
    assert.ok(filenames.includes("configmap.yaml"));
    assert.ok(filenames.includes("secret.yaml"));

    const secretFile = result.files.find((f) => f.filename === "secret.yaml")!;
    assert.ok(secretFile.content.includes("DATABASE_URL"));
    assert.ok(secretFile.content.includes("${DATABASE_URL}"));
  });

  test("CICDGenerator generates GitHub Actions workflow file", () => {
    const generator = new CICDGenerator();
    const result = generator.generate(mockFullStackAnalysis);

    assert.equal(result.files.length, 1);
    const workflow = result.files[0];
    assert.equal(workflow.filename, "ci-cd.yml");
    assert.ok(workflow.content.includes("name: AutoOps CI/CD Pipeline"));
    assert.ok(workflow.content.includes("actions/checkout@v4"));
  });

  test("TerraformGenerator generates HCL configurations", () => {
    const generator = new TerraformGenerator();
    const result = generator.generate(mockFullStackAnalysis);

    assert.equal(result.files.length, 4);
    const filenames = result.files.map((f) => f.filename);
    assert.ok(filenames.includes("main.tf"));
    assert.ok(filenames.includes("variables.tf"));
    assert.ok(filenames.includes("outputs.tf"));
    assert.ok(filenames.includes("terraform.tfvars.example"));
  });

  test("InfrastructureValidator flags security vulnerabilities and calculates score", () => {
    const validator = new InfrastructureValidator();
    const dockerGen = new DockerfileGenerator();
    const k8sGen = new KubernetesGenerator();

    const dockerFiles = dockerGen.generate(mockFullStackAnalysis).files;
    const k8sFiles = k8sGen.generate(mockFullStackAnalysis).files;

    const validationResult = validator.validateAll([...dockerFiles, ...k8sFiles]);

    assert.equal(validationResult.passed, true);
    assert.ok(validationResult.summary.score >= 80);

    // Test security leak detection
    const leakFile = {
      filename: "leaked.env",
      path: "leaked.env",
      content: "DATABASE_URL=postgres://root:secretpass123@localhost:5432/db",
      category: "docker" as const,
      fileType: "env",
      description: "Leaked credentials test file",
      validationIssues: [],
    };

    const leakResult = validator.validateAll([leakFile]);
    assert.equal(leakResult.passed, false);
    assert.equal(leakResult.summary.totalErrors, 1);
    assert.equal(leakResult.validatedFiles[0].validationIssues[0].code, "SECURITY_LEAK_DETECTED");
  });
});
