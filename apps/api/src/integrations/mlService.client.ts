import type {
  DeploymentFeatures,
  RiskLevel,
  RiskRecommendation,
} from "@autoops/shared-types";
import { env } from "../config/env.js";

export interface MlRiskPredictionResult {
  risk_score: number;
  risk_percentage: number;
  risk_level: RiskLevel;
  recommendation: RiskRecommendation;
  confidence: number;
  model_version: string;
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

      const data = (await response.json()) as MlRiskPredictionResult;
      return {
        risk_score: data.risk_score,
        risk_percentage: data.risk_percentage,
        risk_level: data.risk_level,
        recommendation: data.recommendation,
        confidence: data.confidence ?? 0.85,
        model_version: data.model_version ?? "v1.0.0",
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
   */
  private computeFallbackPrediction(features: DeploymentFeatures): MlRiskPredictionResult {
    const churn = features.lines_added + features.lines_deleted;
    const testCoverageGap = Math.max(0, 100 - features.test_coverage);

    // Baseline fallback risk score formula
    let rawScore =
      0.05 +
      (churn / 4000.0) +
      (features.test_failures * 0.12) +
      (testCoverageGap / 200.0) +
      (features.code_complexity / 150.0) +
      (features.previous_deployment_failures * 0.08) +
      (features.previous_rollback_count * 0.10) -
      (features.deployment_frequency * 0.01);

    rawScore = Math.min(0.95, Math.max(0.05, rawScore));
    const risk_score = Number(rawScore.toFixed(2));
    const risk_percentage = Math.round(risk_score * 100);

    let risk_level: RiskLevel = "LOW";
    let recommendation: RiskRecommendation = "AUTOMATIC_DEPLOYMENT";

    if (risk_percentage > 70) {
      risk_level = "HIGH";
      recommendation = "BLOCK_DEPLOYMENT";
    } else if (risk_percentage > 30) {
      risk_level = "MEDIUM";
      recommendation = "MANUAL_APPROVAL";
    }

    const confidence = Number((0.5 + Math.abs(risk_score - 0.5)).toFixed(2));

    return {
      risk_score,
      risk_percentage,
      risk_level,
      recommendation,
      confidence,
      model_version: "v1.0.0-fallback",
      is_fallback: true,
    };
  }
}

export const mlServiceClient = new MlServiceClient();
