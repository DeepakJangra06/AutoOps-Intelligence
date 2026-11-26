import type {
  GeneratedFile,
  GenerateInfrastructureOptions,
  InfrastructureGenerationRecord,
  StructuredAnalysisResult,
} from "@autoops/shared-types";
import { AppError } from "../utils/AppError.js";
import { projectRepository } from "../repositories/project.repository.js";
import { infrastructureRepository } from "../repositories/infrastructure.repository.js";
import { DockerfileGenerator } from "../engine/generators/DockerfileGenerator.js";
import { KubernetesGenerator } from "../engine/generators/KubernetesGenerator.js";
import { CICDGenerator } from "../engine/generators/CICDGenerator.js";
import { TerraformGenerator } from "../engine/generators/TerraformGenerator.js";
import { infrastructureValidator } from "../engine/validators/InfrastructureValidator.js";
import { aiServiceClient } from "../integrations/aiService.client.js";
import { githubAnalysisService } from "./githubAnalysis.service.js";

const REPO_FETCH_TIMEOUT_MS = 4000;
const EVIDENCE_FILE_CANDIDATES = [
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "Dockerfile",
  "docker-compose.yml",
  "docker-compose.yaml",
];

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class InfrastructureGenerationService {
  private dockerfileGenerator = new DockerfileGenerator();
  private kubernetesGenerator = new KubernetesGenerator();
  private cicdGenerator = new CICDGenerator();
  private terraformGenerator = new TerraformGenerator();

  /**
   * Generates full infrastructure suite based on project's detected stack,
   * validates output, and saves history record to database.
   */
  async generateInfrastructure(
    projectId: string,
    options: GenerateInfrastructureOptions = {},
    userId: string,
  ): Promise<InfrastructureGenerationRecord> {
    if (options.mode === "ai") {
      return this.generateAiInfrastructure(projectId, options, userId);
    }

    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with ID ${projectId} was not found.`);
    }

    if (project.analysisStatus !== "COMPLETED") {
      throw new AppError(
        409,
        "ANALYSIS_REQUIRED",
        "Project must be analyzed before generating infrastructure. Run POST /api/projects/:id/analyze first.",
      );
    }

    // Extract or reconstruct tech stack analysis
    const analysis = this.extractStructuredAnalysis(project);

    // Run generators
    const dockerResult = this.dockerfileGenerator.generate(analysis, options);
    const k8sResult = this.kubernetesGenerator.generate(analysis, options);
    const cicdResult = this.cicdGenerator.generate(analysis, options);
    const terraformResult = this.terraformGenerator.generate(analysis, options);

    const allFiles: GeneratedFile[] = [
      ...dockerResult.files,
      ...k8sResult.files,
      ...cicdResult.files,
      ...terraformResult.files,
    ];

    // Run security and syntax validation
    const validationResult = infrastructureValidator.validateAll(allFiles);

    // Save record to DB
    const savedRecord = await infrastructureRepository.create({
      projectId,
      stackSnapshot: analysis as any,
      files: validationResult.validatedFiles as any,
      validationPassed: validationResult.passed,
      validationSummary: validationResult.summary as any,
      createdBy: userId,
    });

    return this.mapToRecord(savedRecord);
  }

  /**
   * Generates infrastructure configurations using verified repository evidence + LLM,
   * validates all generated Dockerfiles and YAML manifests, and persists the record.
   */
  async generateAiInfrastructure(
    projectId: string,
    options: GenerateInfrastructureOptions = {},
    userId: string,
  ): Promise<InfrastructureGenerationRecord> {
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with ID ${projectId} was not found.`);
    }

    if (project.analysisStatus !== "COMPLETED") {
      throw new AppError(
        409,
        "ANALYSIS_REQUIRED",
        "Project must be analyzed before generating AI infrastructure. Run POST /api/projects/:id/analyze first.",
      );
    }

    const analysis = this.extractStructuredAnalysis(project);
    const evidence = await this.collectRepositoryEvidence(
      project.owner,
      project.repositoryName,
      options.port,
    );

    const stack = Array.from(
      new Set([
        ...(project.detectedLanguages || []),
        ...(project.detectedFrameworks || []),
        ...(project.detectedTechnologies || []),
      ]),
    );

    const aiResult = await aiServiceClient.generateInfrastructure({
      project_name: project.name,
      repository_url: project.repositoryUrl,
      stack,
      environment: options.environment ?? "development",
      include: ["dockerfile", "docker_compose", "kubernetes", "cicd"],
      requirements: options.requirements ?? null,
      detected_languages: project.detectedLanguages || [],
      detected_frameworks: project.detectedFrameworks || [],
      detected_technologies: project.detectedTechnologies || [],
      dependencies: evidence.dependencies,
      detected_ports: evidence.detectedPorts,
      build_commands: evidence.buildCommands,
      start_commands: evidence.startCommands,
      file_excerpts: evidence.fileExcerpts,
      structured_analysis: analysis as unknown as Record<string, unknown>,
      options: {
        replicas: options.replicas,
        cloudProvider: options.cloudProvider,
        databaseType: options.databaseType,
        includeDatabase: options.includeDatabase,
        requestedPort: options.port,
      },
    });

    // Convert AI files to shared GeneratedFile shape and run local InfrastructureValidator
    const candidateFiles: GeneratedFile[] = aiResult.files.map((f) => ({
      filename: f.filename,
      path: f.path,
      category: f.category,
      fileType: f.file_type,
      description: f.description,
      content: f.content,
      validationIssues: (f.validation_issues || []).map((iss) => ({
        file: iss.file,
        severity: iss.severity,
        code: iss.code,
        message: iss.message,
        line: iss.line ?? undefined,
      })),
    }));

    const localValidation = infrastructureValidator.validateAll(candidateFiles);

    // Merge AI-service YAML/Dockerfile issues with local InfrastructureValidator issues (deduped)
    const mergedFiles: GeneratedFile[] = localValidation.validatedFiles.map((lf, idx) => {
      const aiIssues = candidateFiles[idx]?.validationIssues ?? [];
      const seen = new Set(lf.validationIssues.map((i) => `${i.code}:${i.line ?? ""}:${i.message}`));
      const combined = [...lf.validationIssues];
      for (const aiIss of aiIssues) {
        const key = `${aiIss.code}:${aiIss.line ?? ""}:${aiIss.message}`;
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(aiIss);
        }
      }
      return { ...lf, validationIssues: combined };
    });

    const totalErrors = mergedFiles.reduce(
      (sum, f) => sum + f.validationIssues.filter((i) => i.severity === "error").length,
      0,
    );
    const totalWarnings = mergedFiles.reduce(
      (sum, f) => sum + f.validationIssues.filter((i) => i.severity === "warning").length,
      0,
    );
    const score = Math.max(0, 100 - (totalErrors * 25 + totalWarnings * 5));
    const validationPassed = totalErrors === 0;
    const validationSummary = {
      totalFiles: mergedFiles.length,
      totalErrors,
      totalWarnings,
      score,
    };

    const savedRecord = await infrastructureRepository.create({
      projectId,
      stackSnapshot: analysis as any,
      files: mergedFiles as any,
      validationPassed,
      validationSummary: validationSummary as any,
      createdBy: userId,
    });

    return {
      ...this.mapToRecord(savedRecord),
      mode: "ai",
      model: aiResult.model,
      guidance: aiResult.guidance,
      decisions: aiResult.decisions,
      recommendations: aiResult.recommendations,
      warnings: [...aiResult.warnings, ...evidence.warnings],
      reviewRequired: aiResult.review_required,
    };
  }

  private async collectRepositoryEvidence(
    owner: string,
    repo: string,
    explicitPort?: number,
  ): Promise<{
    dependencies: string[];
    detectedPorts: number[];
    buildCommands: string[];
    startCommands: string[];
    fileExcerpts: Array<{ path: string; content: string }>;
    warnings: string[];
  }> {
    const dependencies = new Set<string>();
    const ports = new Set<number>();
    const buildCommands = new Set<string>();
    const startCommands = new Set<string>();
    const fileExcerpts: Array<{ path: string; content: string }> = [];
    const warnings: string[] = [];

    if (explicitPort && explicitPort > 0 && explicitPort <= 65535) {
      ports.add(explicitPort);
    }

    const fetched = await Promise.all(
      EVIDENCE_FILE_CANDIDATES.map(async (filePath) => {
        const content = await withTimeout(
          githubAnalysisService.getFileContent(owner, repo, filePath),
          REPO_FETCH_TIMEOUT_MS,
        );
        return content ? { path: filePath, content } : null;
      }),
    );

    let fetchedCount = 0;
    for (const item of fetched) {
      if (!item) continue;
      fetchedCount++;
      fileExcerpts.push({
        path: item.path,
        content: item.content.slice(0, 3500),
      });

      if (item.path === "package.json") {
        try {
          const pkg = JSON.parse(item.content) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
            scripts?: Record<string, string>;
          };
          for (const dep of Object.keys(pkg.dependencies ?? {})) dependencies.add(dep);
          for (const dep of Object.keys(pkg.devDependencies ?? {})) dependencies.add(dep);
          if (pkg.scripts?.build) buildCommands.add(`npm run build (${pkg.scripts.build})`);
          if (pkg.scripts?.start) startCommands.add(`npm start (${pkg.scripts.start})`);
          if (pkg.scripts?.dev) startCommands.add(`npm run dev (${pkg.scripts.dev})`);
        } catch {
          // ignore malformed package.json
        }
      } else if (item.path === "requirements.txt") {
        for (const line of item.content.split(/\r?\n/)) {
          const clean = line.trim().split(/[#=<>!~[]/)[0]?.trim();
          if (clean) dependencies.add(clean);
        }
      } else if (item.path === "Dockerfile") {
        for (const match of item.content.matchAll(/^\s*EXPOSE\s+(\d{2,5})/gim)) {
          const p = Number.parseInt(match[1] ?? "", 10);
          if (p > 0 && p <= 65535) ports.add(p);
        }
      }
    }

    if (fetchedCount === 0) {
      warnings.push(
        "Live repository files (package.json, requirements.txt, Dockerfile) could not be fetched from GitHub; AI relied on stored analysis metadata.",
      );
    }

    return {
      dependencies: Array.from(dependencies).slice(0, 50),
      detectedPorts: Array.from(ports),
      buildCommands: Array.from(buildCommands),
      startCommands: Array.from(startCommands),
      fileExcerpts,
      warnings,
    };
  }

  /**
   * Retrieves all infrastructure generation history for a project.
   */
  async getHistory(projectId: string): Promise<InfrastructureGenerationRecord[]> {
    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with ID ${projectId} was not found.`);
    }

    const records = await infrastructureRepository.findByProjectId(projectId);
    return records.map((r) => this.mapToRecord(r));
  }

  /**
   * Retrieves the latest generation record for a project.
   */
  async getLatest(projectId: string): Promise<InfrastructureGenerationRecord | null> {
    const record = await infrastructureRepository.findLatestByProjectId(projectId);
    if (!record) {
      return null;
    }
    return this.mapToRecord(record);
  }

  /**
   * Retrieves a specific generation record by ID.
   */
  async getById(generationId: string): Promise<InfrastructureGenerationRecord> {
    const record = await infrastructureRepository.findById(generationId);
    if (!record) {
      throw new AppError(404, "GENERATION_NOT_FOUND", `Infrastructure generation ${generationId} was not found.`);
    }
    return this.mapToRecord(record);
  }

  private extractStructuredAnalysis(project: {
    detectedLanguages: string[];
    detectedFrameworks: string[];
    detectedTechnologies: string[];
    structuredAnalysis?: unknown;
  }): StructuredAnalysisResult {
    if (project.structuredAnalysis && typeof project.structuredAnalysis === "object") {
      return project.structuredAnalysis as StructuredAnalysisResult;
    }

    // Reconstruct default structured analysis if structuredAnalysis is null
    const langs = project.detectedLanguages || [];
    const frameworks = project.detectedFrameworks || [];
    const tech = project.detectedTechnologies || [];

    const isReact = frameworks.includes("React") || frameworks.includes("Next.js") || frameworks.includes("Vue");
    const isNode = frameworks.includes("Express") || frameworks.includes("NestJS") || frameworks.includes("Node.js") || langs.includes("TypeScript") || langs.includes("JavaScript");
    const isPython = langs.includes("Python") || frameworks.includes("FastAPI") || frameworks.includes("Django") || frameworks.includes("Flask");
    const isJava = langs.includes("Java") || frameworks.includes("Spring Boot");

    const hasDb = tech.some((t) => ["PostgreSQL", "MySQL", "MongoDB", "Redis", "Prisma"].includes(t));
    const dbTech = tech.find((t) => ["PostgreSQL", "MySQL", "MongoDB", "Redis"].includes(t)) || null;

    let projectType: StructuredAnalysisResult["projectType"] = "backend";
    if (isReact && isNode) projectType = "full-stack";
    else if (isReact && !isNode && !isPython && !isJava) projectType = "frontend";

    return {
      projectType,
      languages: langs,
      frontend: {
        framework: isReact ? frameworks.find((f) => ["React", "Next.js", "Vue"].includes(f)) || "React" : null,
        language: langs.includes("TypeScript") ? "TypeScript" : langs.includes("JavaScript") ? "JavaScript" : null,
      },
      backend: {
        framework: isNode ? frameworks.find((f) => ["Express", "NestJS", "Fastify"].includes(f)) || "Node.js/Express" : isPython ? frameworks.find((f) => ["FastAPI", "Django", "Flask"].includes(f)) || "FastAPI" : isJava ? "Spring Boot" : null,
        language: isPython ? "Python" : isJava ? "Java" : isNode ? "TypeScript" : langs[0] || "JavaScript",
      },
      database: {
        detected: hasDb,
        technology: dbTech,
        indicators: [],
      },
      packageManagers: isNode ? ["npm"] : isPython ? ["pip"] : isJava ? ["Maven"] : ["npm"],
      buildTools: isJava ? ["Maven"] : isNode ? ["Vite"] : [],
      devops: {
        docker: false,
        kubernetes: false,
        ciCd: false,
        terraform: false,
      },
    };
  }

  private mapToRecord(dbRecord: {
    id: string;
    projectId: string;
    stackSnapshot: unknown;
    files: unknown;
    validationPassed: boolean;
    validationSummary: unknown;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
  }): InfrastructureGenerationRecord {
    return {
      id: dbRecord.id,
      projectId: dbRecord.projectId,
      stackSnapshot: dbRecord.stackSnapshot as StructuredAnalysisResult,
      files: (dbRecord.files as unknown as GeneratedFile[]) || [],
      validationPassed: dbRecord.validationPassed,
      validationSummary: dbRecord.validationSummary as InfrastructureGenerationRecord["validationSummary"],
      createdBy: dbRecord.createdBy,
      createdAt: dbRecord.createdAt.toISOString(),
      updatedAt: dbRecord.updatedAt.toISOString(),
    };
  }
}

export const infrastructureGenerationService = new InfrastructureGenerationService();
