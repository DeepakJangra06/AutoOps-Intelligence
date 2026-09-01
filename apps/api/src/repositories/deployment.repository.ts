import type { DeploymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const deploymentRepository = {
  create(data: {
    projectId: string;
    version: string;
    commitHash: string;
    status: DeploymentStatus;
    riskScore?: number;
    pipelineSteps?: Prisma.InputJsonValue;
    createdBy: string;
  }) {
    return prisma.deployment.create({
      data: {
        projectId: data.projectId,
        version: data.version,
        commitHash: data.commitHash,
        status: data.status,
        riskScore: data.riskScore ?? 0,
        pipelineSteps: data.pipelineSteps,
        createdBy: data.createdBy,
        startedAt: new Date(),
      },
      include: {
        project: true,
      },
    });
  },

  findAll(filters?: { projectId?: string; status?: DeploymentStatus }) {
    const where: Prisma.DeploymentWhereInput = {};
    if (filters?.projectId) {
      where.projectId = filters.projectId;
    }
    if (filters?.status) {
      where.status = filters.status;
    }

    return prisma.deployment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        project: true,
      },
    });
  },

  findById(id: string) {
    return prisma.deployment.findUnique({
      where: { id },
      include: {
        project: true,
        riskPrediction: true,
      },
    });
  },

  update(
    id: string,
    data: {
      status?: DeploymentStatus;
      completedAt?: Date | null;
      duration?: number | null;
      riskScore?: number;
      failureReason?: string | null;
      rollbackStatus?: string | null;
      pipelineSteps?: Prisma.InputJsonValue;
    },
  ) {
    return prisma.deployment.update({
      where: { id },
      data,
      include: {
        project: true,
        riskPrediction: true,
      },
    });
  },

  createRiskPrediction(data: {
    deploymentId: string;
    riskScore: number;
    riskPercentage: number;
    riskLevel: string;
    recommendation: string;
    confidence: number;
    modelVersion: string;
    featureSnapshot: Prisma.InputJsonValue;
  }) {
    return prisma.deploymentRiskPrediction.create({
      data: {
        deploymentId: data.deploymentId,
        riskScore: data.riskScore,
        riskPercentage: data.riskPercentage,
        riskLevel: data.riskLevel,
        recommendation: data.recommendation,
        confidence: data.confidence,
        modelVersion: data.modelVersion,
        featureSnapshot: data.featureSnapshot,
      },
    });
  },

  findRiskPredictionByDeploymentId(deploymentId: string) {
    return prisma.deploymentRiskPrediction.findUnique({
      where: { deploymentId },
      include: {
        deployment: {
          include: {
            project: true,
          },
        },
      },
    });
  },

  findHistoricalPredictionsByProjectId(projectId: string, limit: number = 10) {
    return prisma.deploymentRiskPrediction.findMany({
      where: {
        deployment: {
          projectId,
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        deployment: true,
      },
    });
  },
};

