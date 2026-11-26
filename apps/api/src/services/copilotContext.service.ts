import type {
  DeploymentPipelineStep,
  GeneratedFile,
  InfrastructureValidationIssue,
} from "@autoops/shared-types";
import { prisma } from "../config/prisma.js";
import type {
  AiProjectContextPayload,
  AiProjectDeploymentContext,
  AiProjectFileSnippet,
} from "../integrations/aiService.client.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { infrastructureRepository } from "../repositories/infrastructure.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import { githubAnalysisService } from "./githubAnalysis.service.js";
import { AppError } from "../utils/AppError.js";

const MAX_SNIPPET_CHARS = 2400;
const GITHUB_FETCH_TIMEOUT_MS = 4000;

function truncate(text: string, maxChars: number = MAX_SNIPPET_CHARS): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n... [truncated]`;
}

function scoreRepoFileRelevance(filePath: string, userMessage: string): number {
  const lower = filePath.toLowerCase();
  const query = userMessage.toLowerCase();
  let score = 0;

  if (lower.includes("dockerfile")) score += 10;
  if (lower.includes("docker-compose")) score += 9;
  if (lower.startsWith(".github/workflows/")) score += 9;
  if (lower.includes("k8s/") || lower.includes("kubernetes/") || lower.endsWith(".k8s.yaml")) score += 9;
  if (lower.endsWith(".tf")) score += 8;
  if (lower.endsWith("package.json") || lower.endsWith("requirements.txt") || lower.endsWith("pyproject.toml")) {
    score += 7;
  }
  if (lower === "readme.md" || lower === "architecture.md") score += 6;

  // Boost files whose path or name matches terms in the developer's question
  const tokens = query
    .split(/[^a-z0-9_.-]+/)
    .filter((t) => t.length >= 3);
  for (const token of tokens) {
    if (lower.includes(token)) {
      score += 5;
    }
  }

  return score;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class CopilotContextService {
  async buildContext(
    projectId: string | null | undefined,
    userId: string,
    userRole: string,
    userMessage: string,
  ): Promise<{ projectId: string | null; projectContext?: AiProjectContextPayload }> {
    if (!projectId) {
      return { projectId: null, projectContext: undefined };
    }

    const project = await projectRepository.findById(projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with id ${projectId} was not found.`);
    }

    if (project.createdBy !== userId && userRole !== "ADMIN") {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this project.");
    }

    const contextWarnings: string[] = [];

    if (project.analysisStatus !== "COMPLETED") {
      contextWarnings.push(
        `Project repository analysis status is ${project.analysisStatus}. Run repository analysis for complete stack and file detection.`,
      );
    }

    const [latestInfra, deployments, latestHealth] = await Promise.all([
      infrastructureRepository.findLatestByProjectId(projectId).catch(() => null),
      deploymentRepository.findAll({ projectId }).catch(() => []),
      prisma.applicationHealth
        .findFirst({
          where: { projectId },
          orderBy: { timestamp: "desc" },
        })
        .catch(() => null),
    ]);

    const repositoryFiles: string[] = [];
    const fileExcerpts: AiProjectFileSnippet[] = [];

    // Fetch live GitHub tree & key DevOps file snippets (bounded, non-fatal)
    try {
      const metadata = await withTimeout(
        githubAnalysisService.getRepositoryMetadata(project.owner, project.repositoryName),
        GITHUB_FETCH_TIMEOUT_MS,
        "GitHub metadata",
      );
      const tree = await withTimeout(
        githubAnalysisService.getRepositoryTree(
          project.owner,
          project.repositoryName,
          metadata.defaultBranch,
        ),
        GITHUB_FETCH_TIMEOUT_MS,
        "GitHub tree",
      );

      const blobs = tree
        .filter((item) => item.type === "blob")
        .map((item) => item.path);

      const prioritized = [...blobs].sort(
        (a, b) => scoreRepoFileRelevance(b, userMessage) - scoreRepoFileRelevance(a, userMessage),
      );
      repositoryFiles.push(...prioritized.slice(0, 100));

      const filesToRead = prioritized
        .filter((path) => scoreRepoFileRelevance(path, userMessage) > 0)
        .slice(0, 3);

      const contents = await Promise.all(
        filesToRead.map(async (path) => {
          const content = await withTimeout(
            githubAnalysisService.getFileContent(project.owner, project.repositoryName, path),
            GITHUB_FETCH_TIMEOUT_MS,
            `GitHub file ${path}`,
          ).catch(() => null);
          return { path, content };
        }),
      );

      for (const item of contents) {
        if (item.content) {
          fileExcerpts.push({
            path: item.path,
            source: "repository",
            content: truncate(item.content),
          });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "GitHub context unavailable";
      contextWarnings.push(
        `Live GitHub repository files could not be fetched (${msg}); answering from stored project metadata.`,
      );
    }

    const generatedFiles = (latestInfra?.files as unknown as GeneratedFile[] | null) ?? [];
    const generatedInfrastructureFiles = generatedFiles.map((f) => f.path || f.filename);
    const infrastructureValidationIssues: string[] = [];

    if (generatedFiles.length === 0) {
      contextWarnings.push(
        "No generated infrastructure artifacts exist for this project yet.",
      );
    } else {
      const prioritizedGen = [...generatedFiles].sort(
        (a, b) =>
          scoreRepoFileRelevance(b.path || b.filename, userMessage) -
          scoreRepoFileRelevance(a.path || a.filename, userMessage),
      );

      for (const gf of prioritizedGen.slice(0, 4)) {
        fileExcerpts.push({
          path: gf.path || gf.filename,
          source: "generated",
          content: truncate(gf.content),
        });
      }

      for (const gf of generatedFiles) {
        const issues = (gf.validationIssues ?? []) as InfrastructureValidationIssue[];
        for (const issue of issues) {
          infrastructureValidationIssues.push(
            `[${issue.severity.toUpperCase()}] ${gf.path || gf.filename}: ${issue.message} (${issue.code})`,
          );
        }
      }
    }

    const recentDeployments: AiProjectDeploymentContext[] = deployments
      .slice(0, 5)
      .map((dep) => {
        const steps = (dep.pipelineSteps as unknown as DeploymentPipelineStep[] | null) ?? [];
        const failedSteps = steps
          .filter((s) => s.status === "FAILED")
          .map((s) => {
            const logs = (s.logs ?? []).slice(-3).join(" | ");
            return `Step ${s.stepNumber} (${s.name}): ${s.errorDetails || logs || "FAILED"}`;
          });

        return {
          id: dep.id,
          version: dep.version,
          status: dep.status,
          risk_score: dep.riskScore,
          failure_reason: dep.failureReason,
          commit_hash: dep.commitHash,
          started_at: dep.startedAt.toISOString(),
          failed_steps: failedSteps,
        };
      });

    if (recentDeployments.length === 0) {
      contextWarnings.push("No deployments have been executed for this project yet.");
    }

    if (
      /\b(fail|failed|failure|error|log|logs|crash)\b/i.test(userMessage) &&
      recentDeployments.every((d) => d.status !== "FAILED" && d.failed_steps.length === 0)
    ) {
      contextWarnings.push(
        "No failed deployments or pipeline step errors are recorded in AutoOps for this project, and external CI raw logs are not attached.",
      );
    }

    const healthSummary = latestHealth
      ? {
          health_score: latestHealth.healthScore,
          error_rate: latestHealth.errorRate,
          latency_ms: latestHealth.latency,
          cpu_usage_percent: latestHealth.cpuUsage,
          memory_usage_percent: latestHealth.memoryUsage,
          container_restarts: latestHealth.containerRestarts,
          is_mock: latestHealth.isMock,
          timestamp: latestHealth.timestamp.toISOString(),
        }
      : null;

    return {
      projectId: project.id,
      projectContext: {
        project_id: project.id,
        project_name: project.name,
        repository_url: project.repositoryUrl,
        analysis_status: project.analysisStatus,
        detected_languages: project.detectedLanguages,
        detected_frameworks: project.detectedFrameworks,
        detected_technologies: project.detectedTechnologies,
        structured_analysis:
          (project.structuredAnalysis as Record<string, unknown> | null) ?? null,
        repository_files: repositoryFiles,
        generated_infrastructure_files: generatedInfrastructureFiles,
        file_excerpts: fileExcerpts,
        infrastructure_validation_issues: infrastructureValidationIssues,
        recent_deployments: recentDeployments,
        health_summary: healthSummary,
        context_warnings: contextWarnings,
      },
    };
  }
}

export const copilotContextService = new CopilotContextService();
