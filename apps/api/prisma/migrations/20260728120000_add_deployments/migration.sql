-- CreateEnum
CREATE TYPE "DeploymentStatus" AS ENUM (
    'QUEUED',
    'BUILDING',
    'TESTING',
    'RISK_ANALYSIS',
    'APPROVAL_REQUIRED',
    'DEPLOYING',
    'SUCCESS',
    'FAILED',
    'ROLLED_BACK'
);

-- CreateTable
CREATE TABLE "deployments" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "commitHash" TEXT NOT NULL,
    "status" "DeploymentStatus" NOT NULL DEFAULT 'QUEUED',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "duration" INTEGER,
    "riskScore" INTEGER NOT NULL DEFAULT 0,
    "failureReason" TEXT,
    "rollbackStatus" TEXT,
    "pipelineSteps" JSONB,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deployments_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "deployments_projectId_createdAt_idx" ON "deployments"("projectId", "createdAt" DESC);

CREATE INDEX "deployments_status_idx" ON "deployments"("status");
