import type {
  CreateDeploymentInput,
  Deployment,
  DeploymentFeatures,
  DeploymentPipelineStep,
  DeploymentRiskDetails,
  DeploymentRiskPrediction,
  DeploymentStatus,
  HistoricalRiskPoint,
  PolicyThresholds,
  RelevantFeatureInfo,
  RiskContributingFactor,
  RiskLevel,
  RiskLlmExplanation,
  RiskRecommendation,
} from "@autoops/shared-types";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { projectRepository } from "../repositories/project.repository.js";
import { deploymentRepository } from "../repositories/deployment.repository.js";
import { DeploymentStateMachine } from "../engine/DeploymentStateMachine.js";
import { deploymentPipelineRunner } from "../engine/DeploymentPipelineRunner.js";
import { loadPolicyThresholds } from "../engine/riskPolicy.js";
import { aiServiceClient } from "../integrations/aiService.client.js";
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
      featureSnapshot: {
        ...(mlPrediction.features ?? features),
        relevant_features: mlPrediction.relevant_features,
        policy_thresholds: mlPrediction.policy_thresholds,
      } as never,
    });

    // 5. The ML policy output alone controls the deployment gate and recorded score.
    const pipelineResult = await deploymentPipelineRunner.executePipeline("QUEUED", initialSteps, {
      mode: env.DEPLOYMENT_MODE,
      policyRecommendation: mlPrediction.recommendation,
      mlRiskPercentage: mlPrediction.risk_percentage,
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
        featureSnapshot: {
          ...(mlPred.features ?? features),
          relevant_features: mlPred.relevant_features,
          policy_thresholds: mlPred.policy_thresholds,
        } as never,
      }) as never;
    }

    const storedSnapshot = this.readStoredFeatureSnapshot(predictionRecord!.featureSnapshot);
    const snapshot = storedSnapshot.features;
    const relevantFeatures = storedSnapshot.relevantFeatures;
    const policyThresholds = storedSnapshot.policyThresholds;
    const contributingFactors = this.computeContributingFactors(relevantFeatures);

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
      failureProbability: predictionRecord!.riskScore,
      riskPercentage: predictionRecord!.riskPercentage,
      riskLevel: predictionRecord!.riskLevel as RiskLevel,
      recommendation: predictionRecord!.recommendation as RiskRecommendation,
      confidence: predictionRecord!.confidence,
      modelVersion: predictionRecord!.modelVersion,
      featureSnapshot: snapshot,
      createdAt: predictionRecord!.createdAt.toISOString(),
    };

    let llmExplanation: RiskLlmExplanation | null = null;
    let explanationUnavailableReason: string | null = null;
    try {
      const explanation = await aiServiceClient.explainRisk({
        risk_score: prediction.riskPercentage,
        failure_probability: prediction.failureProbability,
        risk_level: prediction.riskLevel,
        recommendation: prediction.recommendation,
        model_version: prediction.modelVersion,
        confidence: prediction.confidence,
        features: { ...snapshot },
        relevant_features: relevantFeatures,
        deployment_id: id,
        policy_thresholds: {
          low_max: policyThresholds.lowMax,
          medium_max: policyThresholds.mediumMax,
        },
        contributing_factors: contributingFactors.map(
          (factor) => `${factor.name}: ${factor.explanation}`,
        ),
      });

      llmExplanation = {
        explanation: explanation.explanation,
        observedEvidence: explanation.observed_evidence,
        llmHypotheses: explanation.llm_hypotheses,
        contributingFactors: explanation.contributing_factors.map((factor) => ({
          factor: factor.factor,
          evidence: factor.evidence,
          impactDirection: factor.impact_direction,
          isObservedEvidence: factor.is_observed_evidence,
        })),
        suggestedTests: explanation.suggested_tests,
        deploymentPrecautions: explanation.deployment_precautions,
        warnings: explanation.warnings,
        model: explanation.model,
      };
    } catch (error: unknown) {
      if (!(error instanceof AppError)) {
        throw error;
      }
      explanationUnavailableReason = error.message;
      console.warn(
        `[deployment-risk] LLM explanation unavailable for deployment ${id}: ${error.message}`,
      );
    }

    return {
      prediction,
      contributingFactors,
      relevantFeatures,
      policyThresholds,
      confidence: prediction.confidence,
      recommendation: prediction.recommendation,
      historicalRisk,
      llmExplanation,
      explanationUnavailableReason,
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
    const authoritativeRiskPercentage =
      record.riskPrediction?.riskPercentage ?? record.riskScore;
    const authoritativeRecommendation = record.riskPrediction?.recommendation as
      | RiskRecommendation
      | undefined;

    const pipelineResult = await deploymentPipelineRunner.executePipeline("APPROVAL_REQUIRED", existingSteps, {
      mode: env.DEPLOYMENT_MODE,
      policyRecommendation: authoritativeRecommendation,
      mlRiskPercentage: authoritativeRiskPercentage,
      onStatusChange: async (status, steps, riskScore) => {
        await deploymentRepository.update(id, {
          status: status as never,
          pipelineSteps: steps as never,
          riskScore: Math.max(riskScore, authoritativeRiskPercentage),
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

  private readStoredFeatureSnapshot(value: unknown): {
    features: DeploymentFeatures;
    relevantFeatures: RelevantFeatureInfo[];
    policyThresholds: PolicyThresholds;
  } {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new AppError(500, "INVALID_RISK_SNAPSHOT", "Stored deployment risk feature snapshot is invalid.");
    }

    const stored = value as Record<string, unknown>;
    const featureNames: Array<keyof DeploymentFeatures> = [
      "files_changed",
      "lines_added",
      "lines_deleted",
      "test_failures",
      "test_coverage",
      "code_complexity",
      "modules_affected",
      "previous_deployment_failures",
      "deployment_frequency",
      "previous_rollback_count",
    ];
    const features = {} as DeploymentFeatures;
    for (const name of featureNames) {
      const featureValue = stored[name];
      if (typeof featureValue !== "number" || !Number.isFinite(featureValue)) {
        throw new AppError(
          500,
          "INVALID_RISK_SNAPSHOT",
          `Stored deployment risk feature '${name}' is missing or invalid.`,
        );
      }
      features[name] = featureValue;
    }

    const relevantFeatures: RelevantFeatureInfo[] = Array.isArray(stored.relevant_features)
      ? stored.relevant_features.filter((feature): feature is RelevantFeatureInfo => {
          if (typeof feature !== "object" || feature === null || Array.isArray(feature)) {
            return false;
          }
          const candidate = feature as Record<string, unknown>;
          return (
            typeof candidate.name === "string" &&
            typeof candidate.value === "number" &&
            Number.isFinite(candidate.value) &&
            (candidate.importance == null ||
              (typeof candidate.importance === "number" && Number.isFinite(candidate.importance)))
          );
        })
      : [];
    const rawThresholds =
      typeof stored.policy_thresholds === "object" &&
      stored.policy_thresholds !== null &&
      !Array.isArray(stored.policy_thresholds)
        ? (stored.policy_thresholds as Record<string, unknown>)
        : {};
    const fallbackThresholds = loadPolicyThresholds();
    const rawLowMax = rawThresholds.lowMax ?? rawThresholds.low_max;
    const rawMediumMax = rawThresholds.mediumMax ?? rawThresholds.medium_max;
    const lowMax =
      typeof rawLowMax === "number" && Number.isFinite(rawLowMax)
        ? rawLowMax
        : fallbackThresholds.lowMax;
    const mediumMax =
      typeof rawMediumMax === "number" && Number.isFinite(rawMediumMax)
        ? rawMediumMax
        : fallbackThresholds.mediumMax;
    const policyThresholds =
      lowMax >= 0 && lowMax < mediumMax && mediumMax <= 100
        ? { lowMax, mediumMax }
        : fallbackThresholds;

    return { features, relevantFeatures, policyThresholds };
  }

  private computeContributingFactors(
    relevantFeatures: RelevantFeatureInfo[],
  ): RiskContributingFactor[] {
    return relevantFeatures.map((feature) => ({
      name: feature.name.replaceAll("_", " "),
      impact: feature.importance ?? null,
      source: feature.importance == null ? "observed_telemetry" : "model_importance",
      explanation:
        feature.importance == null
          ? `Observed model input value: ${feature.value}. The estimator did not provide an importance value.`
          : `Observed model input value: ${feature.value}. Normalized model feature importance: ${feature.importance}.`,
    }));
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
