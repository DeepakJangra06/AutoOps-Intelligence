import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const infrastructureRepository = {
  create(data: {
    projectId: string;
    stackSnapshot: Prisma.InputJsonValue;
    files: Prisma.InputJsonValue;
    validationPassed: boolean;
    validationSummary: Prisma.InputJsonValue;
    createdBy: string;
  }) {
    return prisma.infrastructureGeneration.create({
      data: {
        projectId: data.projectId,
        stackSnapshot: data.stackSnapshot,
        files: data.files,
        validationPassed: data.validationPassed,
        validationSummary: data.validationSummary,
        createdBy: data.createdBy,
      },
    });
  },

  findByProjectId(projectId: string) {
    return prisma.infrastructureGeneration.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
  },

  findLatestByProjectId(projectId: string) {
    return prisma.infrastructureGeneration.findFirst({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: string) {
    return prisma.infrastructureGeneration.findUnique({
      where: { id },
    });
  },
};
