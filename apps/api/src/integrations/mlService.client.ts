import type {
  DeploymentFeatures,
  PolicyThresholds,
  RelevantFeatureInfo,
  RiskLevel,
  RiskRecommendation,
} from "@autoops/shared-types";
import { env } from "../config/env.js";
import { classifyRiskPercentage, loadPolicyThresholds } from "../engine/riskPolicy.js";

export interface MlRiskPredictionResult {
  failure_probability: number;
  risk_score: number;
  risk_percentage: number;
  risk_level: RiskLevel;
  recommendation: RiskRecommendation;
  confidence: number;
  model_version: string;
  features?: DeploymentFeatures;
  relevant_features: RelevantFeatureInfo[];
  policy_thresholds: PolicyThresholds;
  is_fallback?: boolean;
}

export class MlServiceClient {
  private baseUrl: string;
  private timeoutMs: number;

  constructor(baseUrl: string = env.ML_SERVICE_URL, timeoutMs: number = 3000) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs;
  }

  /**
   * Calls the Python ML Service `POST /predict-risk`.
   * If the service is offline or times out, falls back to a deterministic rule-based calculation.
   */
  async predictRisk(features: DeploymentFeatures): Promise<MlRiskPredictionResult> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/predict-risk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(features),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        console.warn(`[ml-client] ML service returned HTTP ${response.status}. Falling back to rule engine.`);
        return this.computeFallbackPrediction(features);
      }

      const data = (await response.json()) as Partial<MlRiskPredictionResult> & {
        policy_thresholds?: { low_max?: number; medium_max?: number; lowMax?: number; mediumMax?: number };
      };

      const riskScore = Number(data.failure_probability ?? data.risk_score ?? 0);
      const riskPercentage = Number(data.risk_percentage ?? Math.round(riskScore * 100));
      const thresholds = this.normalizeThresholds(data.policy_thresholds);

      return {
        failure_probability: riskScore,
        risk_score: riskScore,
        risk_percentage: riskPercentage,
        risk_level: (data.risk_level as RiskLevel) ?? classifyRiskPercentage(riskPercentage, thresholds).riskLevel,
        recommendation:
          (data.recommendation as RiskRecommendation) ??
          classifyRiskPercentage(riskPercentage, thresholds).recommendation,
        confidence: data.confidence ?? 0.85,
        model_version: data.model_version ?? "v1.0.0",
        features: data.features ?? features,
        relevant_features: Array.isArray(data.relevant_features) ? data.relevant_features : [],
        policy_thresholds: thresholds,
        is_fallback: false,
      };
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[ml-client] ML service request failed (${message}). Falling back to rule engine.`);
      return this.computeFallbackPrediction(features);
    }
  }

  /**
   * Safe rule-based fallback algorithm when ML Service is unavailable.
   * Does not invent feature-importance weights.
   */
  private computeFallbackPrediction(features: DeploymentFeatures): MlRiskPredictionResult {
    const thresholds = loadPolicyThresholds();
    const churn = features.lines_added + features.lines_deleted;
    const testCoverageGap = Math.max(0, 100 - features.test_coverage);

    let rawScore =
      0.05 +
      churn / 4000.0 +
      features.test_failures * 0.12 +
      testCoverageGap / 200.0 +
      features.code_complexity / 150.0 +
      features.previous_deployment_failures * 0.08 +
      features.previous_rollback_count * 0.1 -
      features.deployment_frequency * 0.01;

    rawScore = Math.min(0.95, Math.max(0.05, rawScore));
    const risk_score = Number(rawScore.toFixed(2));
    const risk_percentage = Math.round(risk_score * 100);
    const classified = classifyRiskPercentage(risk_percentage, thresholds);
    const confidence = Number((0.5 + Math.abs(risk_score - 0.5)).toFixed(2));

    return {
      failure_probability: risk_score,
      risk_score,
      risk_percentage,
      risk_level: classified.riskLevel,
      recommendation: classified.recommendation,
      confidence,
      model_version: "v1.0.0-fallback",
      features,
      relevant_features: Object.entries(features).map(([name, value]) => ({
        name,
        value: Number(value),
        importance: null,
      })),
      policy_thresholds: thresholds,
      is_fallback: true,
    };
  }

  private normalizeThresholds(
    raw?: { low_max?: number; medium_max?: number; lowMax?: number; mediumMax?: number },
  ): PolicyThresholds {
    const fallback = loadPolicyThresholds();
    const lowMax = raw?.lowMax ?? raw?.low_max ?? fallback.lowMax;
    const mediumMax = raw?.mediumMax ?? raw?.medium_max ?? fallback.mediumMax;
    return lowMax >= 0 && lowMax < mediumMax && mediumMax <= 100
      ? { lowMax, mediumMax }
      : fallback;
  }
}

export const mlServiceClient = new MlServiceClient();
