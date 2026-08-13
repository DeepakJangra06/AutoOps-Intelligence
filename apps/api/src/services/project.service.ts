import { projectRepository } from "../repositories/project.repository.js";
import { githubAnalysisService } from "./githubAnalysis.service.js";
import { parseGithubUrl } from "../utils/githubUrl.js";
import { AppError } from "../utils/AppError.js";
import type { CreateProjectInput } from "../validators/project.validators.js";

export const projectService = {
  async createProject(userId: string, input: CreateProjectInput) {
    const { owner, repositoryName, cleanUrl } = parseGithubUrl(input.repositoryUrl);
    const name = input.name?.trim() || repositoryName;

    const project = await projectRepository.create({
      name,
      repositoryUrl: cleanUrl,
      owner,
      repositoryName,
      createdBy: userId,
      analysisStatus: "PENDING",
    });

    return project;
  },

  async getProjects(userId: string) {
    return projectRepository.findAllByUser(userId);
  },

  async getProjectById(id: string) {
    const project = await projectRepository.findById(id);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with id ${id} was not found`);
    }
    return project;
  },

  async analyzeProject(id: string) {
    const project = await projectRepository.findById(id);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with id ${id} was not found`);
    }

    // Set status to ANALYZING
    await projectRepository.updateStatus(id, "ANALYZING");

    try {
      const analysis = await githubAnalysisService.analyzeRepository(
        project.owner,
        project.repositoryName,
      );

      const updatedProject = await projectRepository.updateAnalysisResults(id, {
        detectedLanguages: analysis.detectedLanguages,
        detectedFrameworks: analysis.detectedFrameworks,
        detectedTechnologies: analysis.detectedTechnologies,
        structuredAnalysis: analysis.structuredAnalysis as unknown as import("@prisma/client").Prisma.InputJsonValue,
        analysisStatus: "COMPLETED",
      });

      return {
        project: updatedProject,
        structuredAnalysis: analysis.structuredAnalysis,
        detectedFiles: analysis.detectedFiles,
        totalFiles: analysis.totalFiles,
        metadata: analysis.metadata,
      };
    } catch (err: unknown) {
      await projectRepository.updateStatus(id, "FAILED");
      if (err instanceof AppError) {
        throw err;
      }
      const message = err instanceof Error ? err.message : "Failed to analyze repository";
      throw new AppError(500, "ANALYSIS_FAILED", message);
    }
  },
};
