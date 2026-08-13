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
