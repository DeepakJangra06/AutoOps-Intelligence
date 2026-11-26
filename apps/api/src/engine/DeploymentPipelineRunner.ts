import type { DeploymentPipelineStep, DeploymentStatus, RiskRecommendation } from "@autoops/shared-types";
import { AppError } from "../utils/AppError.js";
import { DeploymentStateMachine } from "./DeploymentStateMachine.js";
import { loadPolicyThresholds, shouldPauseForPolicy } from "./riskPolicy.js";

export interface PipelineExecutionResult {
  status: DeploymentStatus;
  pipelineSteps: DeploymentPipelineStep[];
  riskScore: number;
  failureReason?: string;
}

export interface PipelineRunOptions {
  mode: "local" | "production";
  simulateHighRisk?: boolean;
  /** Authoritative ML policy action. LLM explanations must not supply this. */
  policyRecommendation?: RiskRecommendation;
  /** Authoritative ML risk percentage. Never overwritten by the LLM. */
  mlRiskPercentage?: number;
  /** When set, the pipeline fails at this step number (local dev testing). */
  failAtStep?: number;
  onStatusChange?: (
    status: DeploymentStatus,
    steps: DeploymentPipelineStep[],
    riskScore: number,
  ) => void | Promise<void>;
}

/** Maps deployment status phases to the pipeline steps executed in that phase. */
const PHASE_STEPS: Record<DeploymentStatus, number[]> = {
  QUEUED: [1, 2],
  BUILDING: [3, 4],
  TESTING: [5],
  RISK_ANALYSIS: [],
  APPROVAL_REQUIRED: [],
  DEPLOYING: [6, 7, 8, 9, 10],
  SUCCESS: [],
  FAILED: [],
  ROLLED_BACK: [],
};

/** After completing steps in a phase, the deployment transitions to this status. */
const PHASE_NEXT_STATUS: Partial<Record<DeploymentStatus, DeploymentStatus>> = {
  QUEUED: "BUILDING",
  BUILDING: "TESTING",
  TESTING: "RISK_ANALYSIS",
  DEPLOYING: "SUCCESS",
};

export class DeploymentPipelineRunner {
  public static readonly PIPELINE_STEP_DEFINITIONS = [
    { stepNumber: 1, name: "Checkout Repository", description: "Fetch target git commit hash and clone source workspace." },
    { stepNumber: 2, name: "Install Dependencies", description: "Resolve lockfile dependencies and prepare build environment." },
    { stepNumber: 3, name: "Run Tests", description: "Execute automated unit and component integration test suite." },
    { stepNumber: 4, name: "Run Code Quality Checks", description: "Run static linter, type-checkers, and code coverage audit." },
    { stepNumber: 5, name: "Build Application", description: "Compile production bundles, assets, and binaries." },
    { stepNumber: 6, name: "Build Docker Image", description: "Assemble multi-stage OCI container image according to stack Dockerfile." },
    { stepNumber: 7, name: "Run Security Checks", description: "Perform dependency vulnerability audit and container image security scan." },
    { stepNumber: 8, name: "Push Docker Image to Container Registry", description: "Publish tagged container image to secure OCI container registry." },
    { stepNumber: 9, name: "Deploy to Kubernetes", description: "Apply Deployment, Service, and ConfigMap manifests to Kubernetes cluster." },
    { stepNumber: 10, name: "Run Health Checks", description: "Execute readiness probes, HTTP /health endpoint checks, and verify rollout." },
  ];

  private static readonly LOCAL_STEP_LOGS: Record<number, string[]> = {
    1: ["[local] Checked out target git commit ref successfully."],
    2: ["[local] Installed dependencies with frozen lockfile."],
    3: ["[local] Unit tests passed (0 failures, 100% pass rate)."],
    4: ["[local] Code quality checks passed cleanly."],
    5: ["[local] Production build completed successfully."],
    6: ["[local] Docker container image built successfully."],
    7: ["[local] Security scan completed: 0 critical vulnerabilities."],
    8: ["[local] Pushed container image to local registry (simulated)."],
    9: ["[local] Applied Kubernetes Deployment & Service manifests (dry-run)."],
    10: ["[local] HTTP health probes returned 200 OK."],
  };

  /**
   * Initializes standard 10-step pipeline array with PENDING statuses.
   */
  public initializeSteps(): DeploymentPipelineStep[] {
    return DeploymentPipelineRunner.PIPELINE_STEP_DEFINITIONS.map((def) => ({
      stepNumber: def.stepNumber,
      name: def.name,
      description: def.description,
      status: "PENDING",
      logs: [],
    }));
  }

  /**
   * Runs or advances the deployment pipeline.
   * In local mode, all steps are simulated without external credentials.
   */
  public async executePipeline(
    currentStatus: DeploymentStatus,
    existingSteps: DeploymentPipelineStep[],
    options: PipelineRunOptions = { mode: "local" },
  ): Promise<PipelineExecutionResult> {
    if (options.mode === "production") {
      throw new AppError(
        501,
        "PRODUCTION_DEPLOYMENT_NOT_CONFIGURED",
        "Production deployment mode is not yet configured. Set DEPLOYMENT_MODE=local for safe development.",
      );
    }

    const steps = existingSteps.length > 0 ? existingSteps.map((s) => ({ ...s })) : this.initializeSteps();
    let status = currentStatus;
    const thresholds = loadPolicyThresholds();
    let riskScore =
      typeof options.mlRiskPercentage === "number"
        ? options.mlRiskPercentage
        : options.simulateHighRisk
          ? 85
          : 25;

    const notify = async (nextStatus: DeploymentStatus) => {
      if (options.onStatusChange) {
        await options.onStatusChange(nextStatus, steps, riskScore);
      }
    };

    // Resume from APPROVAL_REQUIRED: skip to deploying phase
    if (status === "APPROVAL_REQUIRED") {
      status = DeploymentStateMachine.transition(status, "DEPLOYING");
      await notify(status);
      return this.runDeployingPhase(status, steps, riskScore, options, notify);
    }

    // QUEUED -> BUILDING (steps 1-2)
    if (status === "QUEUED") {
      status = DeploymentStateMachine.transition(status, "BUILDING");
      await notify(status);

      const failed = await this.runSteps(steps, PHASE_STEPS.QUEUED, options);
      if (failed) {
        return this.buildFailureResult(status, steps, riskScore, failed);
      }

      status = DeploymentStateMachine.transition(status, "TESTING");
      await notify(status);
    }

    // BUILDING -> TESTING (steps 3-4) — status is already TESTING after QUEUED phase
    if (status === "TESTING") {
      const failed = await this.runSteps(steps, PHASE_STEPS.BUILDING, options);
      if (failed) {
        return this.buildFailureResult(status, steps, riskScore, failed);
      }

      status = DeploymentStateMachine.transition(status, "RISK_ANALYSIS");
      await notify(status);
    }

    // TESTING -> RISK_ANALYSIS (step 5 + risk scoring)
    if (status === "RISK_ANALYSIS") {
      const failed = await this.runSteps(steps, PHASE_STEPS.TESTING, options);
      if (failed) {
        return this.buildFailureResult(status, steps, riskScore, failed);
      }

      const buildStep = steps.find((s) => s.stepNumber === 5);
      if (buildStep) {
        buildStep.logs = [
          ...(buildStep.logs || []),
          `[local] Risk analysis computed risk score: ${riskScore}/100.`,
        ];
      }

      const pauseForPolicy =
        options.simulateHighRisk ||
        (options.policyRecommendation
          ? shouldPauseForPolicy(options.policyRecommendation)
          : riskScore > thresholds.mediumMax);

      if (pauseForPolicy) {
        status = DeploymentStateMachine.transition(status, "APPROVAL_REQUIRED");
        await notify(status);
        return { status, pipelineSteps: steps, riskScore };
      }

      status = DeploymentStateMachine.transition(status, "DEPLOYING");
      await notify(status);
      return this.runDeployingPhase(status, steps, riskScore, options, notify);
    }

    // Should not reach here for normal flow
    return { status, pipelineSteps: steps, riskScore };
  }

  private async runDeployingPhase(
    status: DeploymentStatus,
    steps: DeploymentPipelineStep[],
    riskScore: number,
    options: PipelineRunOptions,
    notify: (nextStatus: DeploymentStatus) => void | Promise<void>,
  ): Promise<PipelineExecutionResult> {
    const failed = await this.runSteps(steps, PHASE_STEPS.DEPLOYING, options);
    if (failed) {
      return this.buildFailureResult(status, steps, riskScore, failed);
    }

    const nextStatus = DeploymentStateMachine.transition(status, PHASE_NEXT_STATUS.DEPLOYING!);
    await notify(nextStatus);

    return { status: nextStatus, pipelineSteps: steps, riskScore };
  }

  private async runSteps(
    steps: DeploymentPipelineStep[],
    stepNumbers: number[],
    options: PipelineRunOptions,
  ): Promise<string | null> {
    for (const stepNumber of stepNumbers) {
      const failed = await this.executeStep(steps, stepNumber, options);
      if (failed) {
        return failed;
      }
    }
    return null;
  }

  private async executeStep(
    steps: DeploymentPipelineStep[],
    stepNumber: number,
    options: PipelineRunOptions,
  ): Promise<string | null> {
    const target = steps.find((s) => s.stepNumber === stepNumber);
    if (!target) return null;

    target.status = "RUNNING";
    await this.simulateDelay();

    if (options.failAtStep === stepNumber) {
      const reason = `Pipeline step ${stepNumber} (${target.name}) failed during local simulation.`;
      target.status = "FAILED";
      target.errorDetails = reason;
      target.logs = [...(target.logs || []), `[local] Step failed: ${reason}`];
      return reason;
    }

    target.status = "PASSED";
    target.durationSeconds = Math.floor(Math.random() * 3) + 1;
    target.logs = [
      ...(target.logs || []),
      ...(DeploymentPipelineRunner.LOCAL_STEP_LOGS[stepNumber] || [`[local] Step ${stepNumber} completed.`]),
    ];
    return null;
  }

  private buildFailureResult(
    currentStatus: DeploymentStatus,
    steps: DeploymentPipelineStep[],
    riskScore: number,
    failureReason: string,
  ): PipelineExecutionResult {
    const failedStatus = DeploymentStateMachine.transition(currentStatus, "FAILED");
    return {
      status: failedStatus,
      pipelineSteps: steps,
      riskScore,
      failureReason,
    };
  }

  private simulateDelay(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export const deploymentPipelineRunner = new DeploymentPipelineRunner();
