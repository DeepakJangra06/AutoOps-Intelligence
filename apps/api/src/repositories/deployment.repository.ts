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
      },
    });
  },
};
