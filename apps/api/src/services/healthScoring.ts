import type { HealthScoreWeights } from "@autoops/shared-types";

export const DEFAULT_HEALTH_WEIGHTS: HealthScoreWeights = {
  errorRateMultiplier: 4.0,
  latencyThresholdMs: 100,
  latencyMultiplier: 0.1,
  cpuThresholdPercent: 70,
  memoryThresholdPercent: 80,
  resourceMultiplier: 0.5,
  restartPenaltyPerInstance: 10.0,
};

export interface HealthScoreBreakdown {
  healthScore: number;
  status: "healthy" | "degraded" | "unhealthy";
  penalties: {
    errorRatePenalty: number;
    latencyPenalty: number;
    resourcePenalty: number;
    restartPenalty: number;
    totalPenalty: number;
  };
  weights: HealthScoreWeights;
  formula: string;
}

export class HealthScoringSystem {
  private weights: HealthScoreWeights;

  constructor(customWeights: Partial<HealthScoreWeights> = {}) {
    this.weights = { ...DEFAULT_HEALTH_WEIGHTS, ...customWeights };
  }

  /**
   * Computes the Application Health Score (0 - 100) using configurable penalty functions.
   *
   * Formula:
   * Health Score = 100 - ErrorRatePenalty - LatencyPenalty - ResourceUsagePenalty - ContainerRestartPenalty
   */
  calculateHealthScore(metrics: {
    errorRate: number; // percentage (0.0 to 100.0)
    latency: number; // milliseconds
    cpuUsage: number; // percentage (0.0 to 100.0)
    memoryUsage: number; // percentage (0.0 to 100.0)
    containerRestarts: number; // count
  }): HealthScoreBreakdown {
    const {
      errorRateMultiplier,
      latencyThresholdMs,
      latencyMultiplier,
      cpuThresholdPercent,
      memoryThresholdPercent,
      resourceMultiplier,
      restartPenaltyPerInstance,
    } = this.weights;

    // 1. Error Rate Penalty (capped at 40 points)
    const errorRatePenalty = Math.min(40, Math.max(0, metrics.errorRate) * errorRateMultiplier);

    // 2. Latency Penalty (capped at 30 points for latency exceeding baseline threshold)
    const excessLatency = Math.max(0, metrics.latency - latencyThresholdMs);
    const latencyPenalty = Math.min(30, excessLatency * latencyMultiplier);

    // 3. Resource Usage Penalty (capped at 20 points for high CPU or Memory pressure)
    const excessCpu = Math.max(0, metrics.cpuUsage - cpuThresholdPercent);
    const excessMemory = Math.max(0, metrics.memoryUsage - memoryThresholdPercent);
    const resourcePenalty = Math.min(
      20,
      excessCpu * resourceMultiplier + excessMemory * resourceMultiplier,
    );

    // 4. Container Restart Penalty (capped at 30 points)
    const restartPenalty = Math.min(
      30,
      Math.max(0, metrics.containerRestarts) * restartPenaltyPerInstance,
    );

    const totalPenalty = errorRatePenalty + latencyPenalty + resourcePenalty + restartPenalty;
    const rawScore = 100 - totalPenalty;
    const healthScore = Number(Math.max(0, Math.min(100, rawScore)).toFixed(1));

    let status: "healthy" | "degraded" | "unhealthy" = "healthy";
    if (healthScore < 50 || metrics.errorRate > 15 || metrics.containerRestarts >= 3) {
      status = "unhealthy";
    } else if (healthScore < 80 || metrics.errorRate > 3 || metrics.latency > 300) {
      status = "degraded";
    }

    return {
      healthScore,
      status,
      penalties: {
        errorRatePenalty: Number(errorRatePenalty.toFixed(1)),
        latencyPenalty: Number(latencyPenalty.toFixed(1)),
        resourcePenalty: Number(resourcePenalty.toFixed(1)),
        restartPenalty: Number(restartPenalty.toFixed(1)),
        totalPenalty: Number(totalPenalty.toFixed(1)),
      },
      weights: this.weights,
      formula:
        "HealthScore = Math.max(0, 100 - ErrorRatePenalty - LatencyPenalty - ResourcePenalty - RestartPenalty)",
    };
  }
}

export const defaultHealthScoringSystem = new HealthScoringSystem();
