import type {
  CreateDeploymentInput,
  Deployment,
  DeploymentFeatures,
  DeploymentPipelineStep,
  DeploymentRiskDetails,
  DeploymentRiskPrediction,
  DeploymentStatus,
  HistoricalRiskPoint,
  RiskContributingFactor,
  RiskLevel,
  RiskRecommendation,
} from "@autoops/shared-types";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { projectRepository } from "../repositories/project.repository.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { DeploymentStateMachine } from "../engine/DeploymentStateMachine.js";
import { deploymentPipelineRunner } from "../engine/DeploymentPipelineRunner.js";
import { mlServiceClient } from "../integrations/mlService.client.js";
import { featureCollector } from "./featureCollector.js";
import { rollbackEngine } from "./rollbackEngine.js";

export class DeploymentService {
  /**
   * Creates and initiates a new CI/CD deployment pipeline, integrating ML risk prediction.
   */
  async createDeployment(input: CreateDeploymentInput, userId: string): Promise<Deployment> {
    const project = await projectRepository.findById(input.projectId);
    if (!project) {
      throw new AppError(404, "PROJECT_NOT_FOUND", `Project with ID ${input.projectId} was not found.`);
    }

    const previousStable = await rollbackEngine.getPreviousStableDeployment(input.projectId);
    const version = input.version || `v1.${Math.floor(Math.random() * 10)}.${Math.floor(Math.random() * 100)}`;
    const commitHash = input.commitHash || Math.random().toString(16).substring(2, 9);
    const initialSteps = deploymentPipelineRunner.initializeSteps();

    // 1. Collect deployment features
    const features = await featureCollector.collectFeatures(input.projectId, {
      simulateHighRisk: input.simulateHighRisk,
      commitHash,
    });

    // 2. Call ML Risk Service (with fallback handling if offline)
    const mlPrediction = await mlServiceClient.predictRisk(features);

    // 3. Create initial deployment database record
    const createdRecord = await deploymentRepository.create({
      projectId: input.projectId,
      version,
      commitHash,
      status: "QUEUED",
      riskScore: mlPrediction.risk_percentage,
      pipelineSteps: initialSteps as never,
      createdBy: userId,
      previousStableId: previousStable?.id ?? null,
    } as never);


    // 4. Store prediction snapshot in database
    await deploymentRepository.createRiskPrediction({
      deploymentId: createdRecord.id,
      riskScore: mlPrediction.risk_score,
      riskPercentage: mlPrediction.risk_percentage,
      riskLevel: mlPrediction.risk_level,
      recommendation: mlPrediction.recommendation,
      confidence: mlPrediction.confidence,
      modelVersion: mlPrediction.model_version,
      featureSnapshot: features as never,
    });

    // 5. Decision logic: Medium/High risk requires approval or blocks automatic pipeline execution
    const isHighRisk =
      input.simulateHighRisk ||
      mlPrediction.risk_level === "HIGH" ||
      mlPrediction.risk_level === "MEDIUM" ||
      mlPrediction.recommendation !== "AUTOMATIC_DEPLOYMENT";

    const pipelineResult = await deploymentPipelineRunner.executePipeline("QUEUED", initialSteps, {
      mode: env.DEPLOYMENT_MODE,
      simulateHighRisk: isHighRisk,
      onStatusChange: async (status, steps, riskScore) => {
        await deploymentRepository.update(createdRecord.id, {
          status: status as never,
          pipelineSteps: steps as never,
          riskScore: Math.max(riskScore, mlPrediction.risk_percentage),
        });
      },
    });

    const startTime = createdRecord.startedAt.getTime();
    const isTerminal = pipelineResult.status === "SUCCESS" || pipelineResult.status === "FAILED";
    const completedAt = isTerminal ? new Date() : null;
    const duration = completedAt ? Math.floor((completedAt.getTime() - startTime) / 1000) : null;

    const updated = await deploymentRepository.update(createdRecord.id, {
      status: pipelineResult.status as never,
      riskScore: Math.max(pipelineResult.riskScore, mlPrediction.risk_percentage),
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
   * Retrieves risk prediction details, contributing factors, and historical trend for a deployment.
   */
  async getDeploymentRisk(id: string): Promise<DeploymentRiskDetails> {
    const deploymentRecord = await deploymentRepository.findById(id);
    if (!deploymentRecord) {
      throw new AppError(404, "DEPLOYMENT_NOT_FOUND", `Deployment with ID ${id} was not found.`);
    }

    let predictionRecord = await deploymentRepository.findRiskPredictionByDeploymentId(id);

    if (!predictionRecord) {
      // Fallback: generate on the fly if prediction record was not saved earlier
      const features = await featureCollector.collectFeatures(deploymentRecord.projectId, {
        simulateHighRisk: deploymentRecord.riskScore >= 70,
        commitHash: deploymentRecord.commitHash,
      });
      const mlPred = await mlServiceClient.predictRisk(features);
      predictionRecord = await deploymentRepository.createRiskPrediction({
        deploymentId: id,
        riskScore: mlPred.risk_score,
        riskPercentage: mlPred.risk_percentage,
        riskLevel: mlPred.risk_level,
        recommendation: mlPred.recommendation,
        confidence: mlPred.confidence,
        modelVersion: mlPred.model_version,
        featureSnapshot: features as never,
      }) as never;
    }

    const snapshot = (predictionRecord?.featureSnapshot as unknown as DeploymentFeatures) || {
      files_changed: 8,
      lines_added: 180,
      lines_deleted: 45,
      test_failures: 0,
      test_coverage: 85.0,
      code_complexity: 15.0,
      modules_affected: 2,
      previous_deployment_failures: 0,
      deployment_frequency: 5,
      previous_rollback_count: 0,
    };

    const contributingFactors = this.computeContributingFactors(snapshot);

    const historicalRecords = await deploymentRepository.findHistoricalPredictionsByProjectId(
      deploymentRecord.projectId,
      10,
    );

    const historicalRisk: HistoricalRiskPoint[] = historicalRecords.map((r) => ({
      id: r.id,
      version: r.deployment.version,
      riskPercentage: r.riskPercentage,
      riskLevel: r.riskLevel as RiskLevel,
      timestamp: r.createdAt.toISOString(),
    }));

    const prediction: DeploymentRiskPrediction = {
      id: predictionRecord!.id,
      deploymentId: predictionRecord!.deploymentId,
      riskScore: predictionRecord!.riskScore,
      riskPercentage: predictionRecord!.riskPercentage,
      riskLevel: predictionRecord!.riskLevel as RiskLevel,
      recommendation: predictionRecord!.recommendation as RiskRecommendation,
      confidence: predictionRecord!.confidence,
      modelVersion: predictionRecord!.modelVersion,
      featureSnapshot: snapshot,
      createdAt: predictionRecord!.createdAt.toISOString(),
    };

    return {
      prediction,
      contributingFactors,
      confidence: prediction.confidence,
      recommendation: prediction.recommendation,
      historicalRisk,
    };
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

  private computeContributingFactors(features: DeploymentFeatures): RiskContributingFactor[] {
    const churn = features.lines_added + features.lines_deleted;
    const coverageGap = Math.max(0, 100 - features.test_coverage);

    const factors: RiskContributingFactor[] = [
      {
        name: "Code Churn & Size",
        impact: Number(Math.min(1.0, churn / 3000.0).toFixed(2)),
        explanation: `${churn} lines modified across ${features.files_changed} files (${features.lines_added} additions, ${features.lines_deleted} deletions).`,
      },
      {
        name: "Test Suite Coverage",
        impact: Number(Math.min(1.0, coverageGap / 100.0).toFixed(2)),
        explanation: `${features.test_coverage}% automated test coverage (${coverageGap.toFixed(1)}% code uncovered).`,
      },
      {
        name: "Failing Unit Tests",
        impact: Number(Math.min(1.0, (features.test_failures * 0.25)).toFixed(2)),
        explanation: `${features.test_failures} failing test assertions detected prior to release.`,
      },
      {
        name: "Cyclomatic Code Complexity",
        impact: Number(Math.min(1.0, features.code_complexity / 100.0).toFixed(2)),
        explanation: `McCabe complexity score of ${features.code_complexity} across ${features.modules_affected} affected modules.`,
      },
      {
        name: "Historical Failures & Rollbacks",
        impact: Number(Math.min(1.0, (features.previous_rollback_count * 0.3 + features.previous_deployment_failures * 0.15)).toFixed(2)),
        explanation: `${features.previous_rollback_count} past rollbacks out of ${features.previous_deployment_failures} total deployment failures.`,
      },
    ];

    return factors.sort((a, b) => b.impact - a.impact);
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
    isStable?: boolean;
    stabilizedAt?: Date | null;
    previousStableId?: string | null;
    rollbackReason?: string | null;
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
      isStable: dbRecord.isStable ?? false,
      stabilizedAt: dbRecord.stabilizedAt ? dbRecord.stabilizedAt.toISOString() : null,
      previousStableId: dbRecord.previousStableId ?? null,
      rollbackReason: dbRecord.rollbackReason ?? null,
      pipelineSteps: (dbRecord.pipelineSteps as unknown as DeploymentPipelineStep[]) || [],
      createdBy: dbRecord.createdBy,
      createdAt: dbRecord.createdAt.toISOString(),
      updatedAt: dbRecord.updatedAt.toISOString(),
    };
  }
}


export const deploymentService = new DeploymentService();
