import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { ProjectIntelligenceEngine } from "../ProjectIntelligenceEngine.js";
import { LanguageDetector } from "../detectors/LanguageDetector.js";
import { FrontendDetector } from "../detectors/FrontendDetector.js";
import { BackendDetector } from "../detectors/BackendDetector.js";
import { DatabaseDetector } from "../detectors/DatabaseDetector.js";
import { PackageManagerDetector } from "../detectors/PackageManagerDetector.js";
import { BuildToolDetector } from "../detectors/BuildToolDetector.js";
import { DevOpsDetector } from "../detectors/DevOpsDetector.js";
import type { AnalysisContext, IDetector } from "../types.js";

describe("Project Intelligence Engine & Modular Detectors", () => {

  test("LanguageDetector identifies programming languages from file extensions", async () => {
    const context: AnalysisContext = {
      blobPaths: ["src/index.ts", "src/components/App.tsx", "scripts/build.js", "main.py"],
      getFileContent: async () => null,
    };

    const detector = new LanguageDetector();
    const result = await detector.detect(context);

    assert.ok(result.languages.includes("TypeScript"));
    assert.ok(result.languages.includes("JavaScript"));
    assert.ok(result.languages.includes("Python"));
  });

  test("FrontendDetector identifies React and TypeScript for frontend projects", async () => {
    const context: AnalysisContext = {
      blobPaths: ["package.json", "vite.config.ts", "src/App.tsx"],
      getFileContent: async (path: string) => {
        if (path === "package.json") {
          return JSON.stringify({
            dependencies: { react: "^18.0.0", "react-dom": "^18.0.0" },
            devDependencies: { vite: "^5.0.0" },
          });
        }
        return null;
      },
    };

    const detector = new FrontendDetector();
    const result = await detector.detect(context);

    assert.equal(result.frontend.framework, "React");
    assert.equal(result.frontend.language, "TypeScript");
  });

  test("BackendDetector identifies Express and TypeScript for Node API backend", async () => {
    const context: AnalysisContext = {
      blobPaths: ["package.json", "src/server.ts", "src/routes.ts"],
      getFileContent: async (path: string) => {
        if (path === "package.json") {
          return JSON.stringify({
            dependencies: { express: "^4.18.0" },
          });
        }
        return null;
      },
    };

    const detector = new BackendDetector();
    const result = await detector.detect(context);

    assert.equal(result.backend.framework, "Express");
    assert.equal(result.backend.language, "TypeScript");
  });

  test("DatabaseDetector identifies PostgreSQL and Prisma ORM", async () => {
    const context: AnalysisContext = {
      blobPaths: ["package.json", "prisma/schema.prisma"],
      getFileContent: async (path: string) => {
        if (path === "package.json") {
          return JSON.stringify({
            dependencies: { "@prisma/client": "^5.0.0", pg: "^8.11.0" },
          });
        }
        if (path === "prisma/schema.prisma") {
          return 'datasource db {\n  provider = "postgresql"\n}';
        }
        return null;
      },
    };

    const detector = new DatabaseDetector();
    const result = await detector.detect(context);

    assert.equal(result.database.detected, true);
    assert.equal(result.database.technology, "PostgreSQL");
  });

  test("DevOpsDetector detects Docker, CI/CD and Kubernetes flags", async () => {
    const context: AnalysisContext = {
      blobPaths: [
        "Dockerfile",
        "docker-compose.yml",
        ".github/workflows/ci.yml",
        "k8s/deployment.yaml",
      ],
      getFileContent: async () => null,
    };

    const detector = new DevOpsDetector();
    const result = await detector.detect(context);

    assert.equal(result.devops.docker, true);
    assert.equal(result.devops.kubernetes, true);
    assert.equal(result.devops.ciCd, true);
    assert.equal(result.devops.terraform, false);
  });

  test("ProjectIntelligenceEngine computes full-stack profile matching required structure", async () => {
    const context: AnalysisContext = {
      blobPaths: [
        "package.json",
        "package-lock.json",
        "vite.config.ts",
        "tsconfig.json",
        "src/App.tsx",
        "src/server.ts",
        "prisma/schema.prisma",
        "Dockerfile",
        ".github/workflows/ci.yml",
      ],
      getFileContent: async (path: string) => {
        if (path === "package.json") {
          return JSON.stringify({
            dependencies: { react: "^18.0.0", express: "^4.18.0", pg: "^8.0.0" },
            devDependencies: { vite: "^5.0.0" },
          });
        }
        if (path === "prisma/schema.prisma") {
          return 'datasource db {\n  provider = "postgresql"\n}';
        }
        return null;
      },
    };

    const engine = new ProjectIntelligenceEngine();
    const profile = await engine.analyze(context);

    assert.equal(profile.projectType, "full-stack");
    assert.equal(profile.frontend.framework, "React");
    assert.equal(profile.frontend.language, "TypeScript");
    assert.equal(profile.backend.framework, "Express");
    assert.equal(profile.backend.language, "TypeScript");
    assert.equal(profile.database.detected, true);
    assert.equal(profile.database.technology, "PostgreSQL");
    assert.equal(profile.devops.docker, true);
    assert.equal(profile.devops.kubernetes, false);
    assert.equal(profile.devops.ciCd, true);
    assert.equal(profile.devops.terraform, false);
    assert.ok(profile.packageManagers.includes("npm"));
    assert.ok(profile.buildTools.includes("Vite"));
  });

  test("ProjectIntelligenceEngine allows registering custom detectors dynamically", async () => {
    interface CustomResult {
      securityScanning: boolean;
    }

    class CustomSecurityDetector implements IDetector<CustomResult> {
      readonly name = "CustomSecurityDetector";
      async detect(context: AnalysisContext): Promise<CustomResult> {
        return {
          securityScanning: context.blobPaths.some((p) => p.includes("snyk") || p.includes("trivy")),
        };
      }
    }

    const engine = new ProjectIntelligenceEngine();
    engine.registerDetector(new CustomSecurityDetector());

    const context: AnalysisContext = {
      blobPaths: ["trivy.yaml"],
      getFileContent: async () => null,
    };

    const result = await engine.analyze(context);
    assert.ok(result);
  });
});
