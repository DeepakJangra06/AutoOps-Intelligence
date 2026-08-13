import type {
  AnalysisContext,
  BackendResult,
  BuildToolResult,
  DatabaseResult,
  DevOpsResult,
  FrontendResult,
  IDetector,
  LanguageResult,
  PackageManagerResult,
  ProjectType,
  StructuredAnalysisResult,
} from "./types.js";
import { LanguageDetector } from "./detectors/LanguageDetector.js";
import { FrontendDetector } from "./detectors/FrontendDetector.js";
import { BackendDetector } from "./detectors/BackendDetector.js";
import { DatabaseDetector } from "./detectors/DatabaseDetector.js";
import { PackageManagerDetector } from "./detectors/PackageManagerDetector.js";
import { BuildToolDetector } from "./detectors/BuildToolDetector.js";
import { DevOpsDetector } from "./detectors/DevOpsDetector.js";

export class ProjectIntelligenceEngine {
  private detectors: IDetector<unknown>[] = [];

  constructor() {
    // Register default modular detectors
    this.registerDetector(new LanguageDetector());
    this.registerDetector(new FrontendDetector());
    this.registerDetector(new BackendDetector());
    this.registerDetector(new DatabaseDetector());
    this.registerDetector(new PackageManagerDetector());
    this.registerDetector(new BuildToolDetector());
    this.registerDetector(new DevOpsDetector());
  }

  /**
   * Registers a new modular detector into the engine.
   * Extensible architecture allows adding new detectors without modifying core logic.
   */
  registerDetector(detector: IDetector<unknown>): this {
    this.detectors.push(detector);
    return this;
  }

  /**
   * Runs all registered detectors concurrently against the analysis context
   * and aggregates results into a structured technology profile.
   */
  async analyze(context: AnalysisContext): Promise<StructuredAnalysisResult> {
    const results = await Promise.all(
      this.detectors.map(async (d) => ({
        name: d.name,
        data: await d.detect(context),
      })),
    );

    const resultMap = new Map<string, unknown>();
    for (const r of results) {
      resultMap.set(r.name, r.data);
    }

    const languages = (resultMap.get("LanguageDetector") as LanguageResult | undefined)?.languages ?? [];
    const frontend = (resultMap.get("FrontendDetector") as FrontendResult | undefined)?.frontend ?? {
      framework: null,
      language: null,
    };
    const backend = (resultMap.get("BackendDetector") as BackendResult | undefined)?.backend ?? {
      framework: null,
      language: null,
    };
    const database = (resultMap.get("DatabaseDetector") as DatabaseResult | undefined)?.database ?? {
      detected: false,
      technology: null,
      indicators: [],
    };
    const packageManagers =
      (resultMap.get("PackageManagerDetector") as PackageManagerResult | undefined)?.packageManagers ?? [];
    const buildTools =
      (resultMap.get("BuildToolDetector") as BuildToolResult | undefined)?.buildTools ?? [];
    const devops = (resultMap.get("DevOpsDetector") as DevOpsResult | undefined)?.devops ?? {
      docker: false,
      kubernetes: false,
      ciCd: false,
      terraform: false,
    };

    // Determine Project Type
    const projectType = this.calculateProjectType(
      frontend.framework,
      backend.framework,
      database.detected,
      devops,
      context,
    );

    return {
      projectType,
      languages,
      frontend,
      backend,
      database,
      packageManagers,
      buildTools,
      devops,
    };
  }

  /**
   * Calculates overall project classification based on detected components.
   */
  private calculateProjectType(
    frontendFramework: string | null,
    backendFramework: string | null,
    databaseDetected: boolean,
    devops: DevOpsResult["devops"],
    context: AnalysisContext,
  ): ProjectType {
    const isFullStack =
      (Boolean(frontendFramework) && Boolean(backendFramework)) ||
      (Boolean(frontendFramework) && databaseDetected) ||
      frontendFramework === "Next.js" ||
      frontendFramework === "Nuxt" ||
      frontendFramework === "Remix";

    if (isFullStack) {
      return "full-stack";
    }

    if (frontendFramework) {
      return "frontend";
    }

    if (backendFramework) {
      return "backend";
    }

    if ((devops.docker || devops.kubernetes || devops.terraform) && context.blobPaths.length < 20) {
      return "infrastructure";
    }

    if (context.blobPaths.some((p) => p.endsWith("package.json") || p.endsWith("Cargo.toml"))) {
      return "library";
    }

    return "unknown";
  }
}

// Singleton default engine instance
export const projectIntelligenceEngine = new ProjectIntelligenceEngine();
