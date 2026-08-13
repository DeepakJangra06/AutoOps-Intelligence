import type { AnalysisStatus, Project, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const projectRepository = {
  create(data: {
    name: string;
    repositoryUrl: string;
    owner: string;
    repositoryName: string;
    createdBy: string;
    detectedLanguages?: string[];
    detectedFrameworks?: string[];
    detectedTechnologies?: string[];
    analysisStatus?: AnalysisStatus;
  }): Promise<Project> {
    return prisma.project.create({
      data: {
        name: data.name,
        repositoryUrl: data.repositoryUrl,
        owner: data.owner,
        repositoryName: data.repositoryName,
        createdBy: data.createdBy,
        detectedLanguages: data.detectedLanguages ?? [],
        detectedFrameworks: data.detectedFrameworks ?? [],
        detectedTechnologies: data.detectedTechnologies ?? [],
        analysisStatus: data.analysisStatus ?? "PENDING",
      },
    });
  },

  findAllByUser(userId: string): Promise<Project[]> {
    return prisma.project.findMany({
      where: { createdBy: userId },
      orderBy: { createdAt: "desc" },
    });
  },

  findAll(): Promise<Project[]> {
    return prisma.project.findMany({
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: string): Promise<Project | null> {
    return prisma.project.findUnique({
      where: { id },
    });
  },

  updateStatus(id: string, status: AnalysisStatus): Promise<Project> {
    return prisma.project.update({
      where: { id },
      data: { analysisStatus: status },
    });
  },

  updateAnalysisResults(
    id: string,
    data: {
      detectedLanguages: string[];
      detectedFrameworks: string[];
      detectedTechnologies: string[];
      structuredAnalysis?: Prisma.InputJsonValue;
      analysisStatus: AnalysisStatus;
    },
  ): Promise<Project> {
    return prisma.project.update({
      where: { id },
      data: {
        detectedLanguages: data.detectedLanguages,
        detectedFrameworks: data.detectedFrameworks,
        detectedTechnologies: data.detectedTechnologies,
        ...(data.structuredAnalysis !== undefined ? { structuredAnalysis: data.structuredAnalysis } : {}),
        analysisStatus: data.analysisStatus,
      },
    });
  },
};
