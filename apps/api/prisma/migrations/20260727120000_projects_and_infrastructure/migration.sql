-- CreateEnum
CREATE TYPE "AnalysisStatus" AS ENUM ('PENDING', 'ANALYZING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "repositoryUrl" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "repositoryName" TEXT NOT NULL,
    "detectedLanguages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "detectedFrameworks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "detectedTechnologies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "structuredAnalysis" JSONB,
    "analysisStatus" "AnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infrastructure_generations" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stackSnapshot" JSONB NOT NULL,
    "files" JSONB NOT NULL,
    "validationPassed" BOOLEAN NOT NULL DEFAULT true,
    "validationSummary" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "infrastructure_generations_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_generations" ADD CONSTRAINT "infrastructure_generations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "infrastructure_generations_projectId_createdAt_idx" ON "infrastructure_generations"("projectId", "createdAt" DESC);
