import type {
  CreateDeploymentInput,
  Deployment,
  DeploymentPipelineStep,
  DeploymentStatus,
} from "@autoops/shared-types";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { projectRepository } from "../repositories/project.repository.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { DeploymentStateMachine } from "../engine/DeploymentStateMachine.js";
import { deploymentPipelineRunner } from "../engine/DeploymentPipelineRunner.js";

export class DeploymentService {
  /**
   * Creates and initiates a new CI/CD deployment pipeline.
   */
  async createDeployment(input: CreateDeploymentInput, userId: string): Promise<Deployment> {
    const project = await projectRepository.findById(input.projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with ID ${input.projectId} was not found.`);
    }

    const version = input.version || `v1.${Math.floor(Math.random() * 10)}.${Math.floor(Math.random() * 100)}`;
    const commitHash = input.commitHash || Math.random().toString(16).substring(2, 9);
    const initialSteps = deploymentPipelineRunner.initializeSteps();

    const createdRecord = await deploymentRepository.create({
      projectId: input.projectId,
      version,
      commitHash,
      status: "QUEUED",
      riskScore: 0,
      pipelineSteps: initialSteps as never,
      createdBy: userId,
    });

    const pipelineResult = await deploymentPipelineRunner.executePipeline("QUEUED", initialSteps, {
      mode: env.DEPLOYMENT_MODE,
      simulateHighRisk: input.simulateHighRisk,
      onStatusChange: async (status, steps, riskScore) => {
        await deploymentRepository.update(createdRecord.id, {
          status: status as never,
          pipelineSteps: steps as never,
          riskScore,
        });
      },
    });

    const startTime = createdRecord.startedAt.getTime();
    const isTerminal = pipelineResult.status === "SUCCESS" || pipelineResult.status === "FAILED";
    const completedAt = isTerminal ? new Date() : null;
    const duration = completedAt ? Math.floor((completedAt.getTime() - startTime) / 1000) : null;

    const updated = await deploymentRepository.update(createdRecord.id, {
      status: pipelineResult.status as never,
      riskScore: pipelineResult.riskScore,
      pipelineSteps: pipelineResult.pipelineSteps as never,
      completedAt,
      duration,
      failureReason: pipelineResult.failureReason ?? null,
    });

    return this.mapToDeployment(updated);
  }

  /**
   * Retrieves list of all deployments with optional filters.
   */
  async getDeployments(filters?: { projectId?: string; status?: DeploymentStatus }): Promise<Deployment[]> {
    const records = await deploymentRepository.findAll(filters);
    return records.map((r) => this.mapToDeployment(r));
  }

  /**
   * Retrieves single deployment record by ID.
   */
  async getDeploymentById(id: string): Promise<Deployment> {
    const record = await deploymentRepository.findById(id);
    if (!record) {
      throw new AppError(404, "DEPLOYMENT_NOT_FOUND", `Deployment with ID ${id} was not found.`);
    }
    return this.mapToDeployment(record);
  }

  /**
   * Approves a deployment paused in APPROVAL_REQUIRED state and resumes pipeline execution.
   */
  async approveDeployment(id: string, _userId: string): Promise<Deployment> {
    const record = await deploymentRepository.findById(id);
    if (!record) {
      throw new AppError(404, "DEPLOYMENT_NOT_FOUND", `Deployment with ID ${id} was not found.`);
    }

    const currentStatus = record.status as DeploymentStatus;
    if (currentStatus !== "APPROVAL_REQUIRED") {
      throw new AppError(
        400,
        "INVALID_STATE_TRANSITION",
        `Only deployments in 'APPROVAL_REQUIRED' status can be approved. Current status is '${currentStatus}'.`,
      );
    }

    DeploymentStateMachine.transition(currentStatus, "DEPLOYING");

    const existingSteps = (record.pipelineSteps as unknown as DeploymentPipelineStep[]) || [];

    const pipelineResult = await deploymentPipelineRunner.executePipeline("APPROVAL_REQUIRED", existingSteps, {
      mode: env.DEPLOYMENT_MODE,
      onStatusChange: async (status, steps, riskScore) => {
        await deploymentRepository.update(id, {
          status: status as never,
          pipelineSteps: steps as never,
          riskScore,
        });
      },
    });

    const startTime = record.startedAt.getTime();
    const isTerminal = pipelineResult.status === "SUCCESS" || pipelineResult.status === "FAILED";
    const completedAt = isTerminal ? new Date() : null;
    const duration = completedAt ? Math.floor((completedAt.getTime() - startTime) / 1000) : null;

    const updated = await deploymentRepository.update(id, {
      status: pipelineResult.status as never,
      pipelineSteps: pipelineResult.pipelineSteps as never,
      completedAt,
      duration,
      failureReason: pipelineResult.failureReason ?? null,
    });

    return this.mapToDeployment(updated);
  }

  /**
   * Triggers a rollback for a deployment in SUCCESS or FAILED state.
   */
  async rollbackDeployment(id: string, _userId: string): Promise<{ deployment: Deployment; message: string }> {
    const record = await deploymentRepository.findById(id);
    if (!record) {
      throw new AppError(404, "DEPLOYMENT_NOT_FOUND", `Deployment with ID ${id} was not found.`);
    }

    const currentStatus = record.status as DeploymentStatus;
    DeploymentStateMachine.transition(currentStatus, "ROLLED_BACK");

    const existingSteps = (record.pipelineSteps as unknown as DeploymentPipelineStep[]) || [];
    const updatedSteps = existingSteps.map((step) => {
      if (step.stepNumber >= 9) {
        return {
          ...step,
          logs: [
            ...(step.logs || []),
            `[local] Rollback: reverted Kubernetes deployment to previous revision (simulated).`,
          ],
        };
      }
      return step;
    });

    const updated = await deploymentRepository.update(id, {
      status: "ROLLED_BACK" as never,
      rollbackStatus: "COMPLETED",
      pipelineSteps: updatedSteps as never,
    });

    return {
      deployment: this.mapToDeployment(updated),
      message: `Deployment ${id} (version ${record.version}) was successfully rolled back.`,
    };
  }

  private mapToDeployment(dbRecord: {
    id: string;
    projectId: string;
    version: string;
    commitHash: string;
    status: string;
    startedAt: Date;
    completedAt: Date | null;
    duration: number | null;
    riskScore: number;
    failureReason: string | null;
    rollbackStatus: string | null;
    pipelineSteps: unknown;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
  }): Deployment {
    return {
      id: dbRecord.id,
      projectId: dbRecord.projectId,
      version: dbRecord.version,
      commitHash: dbRecord.commitHash,
      status: dbRecord.status as DeploymentStatus,
      startedAt: dbRecord.startedAt.toISOString(),
      completedAt: dbRecord.completedAt ? dbRecord.completedAt.toISOString() : null,
      duration: dbRecord.duration,
      riskScore: dbRecord.riskScore,
      failureReason: dbRecord.failureReason,
      rollbackStatus: dbRecord.rollbackStatus,
      pipelineSteps: (dbRecord.pipelineSteps as unknown as DeploymentPipelineStep[]) || [],
      createdBy: dbRecord.createdBy,
      createdAt: dbRecord.createdAt.toISOString(),
      updatedAt: dbRecord.updatedAt.toISOString(),
    };
  }
}

export const deploymentService = new DeploymentService();
