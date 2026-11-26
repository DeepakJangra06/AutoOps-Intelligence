import type { RiskLevel, RiskRecommendation } from "@autoops/shared-types";
import { env } from "../config/env.js";

export interface PolicyThresholds {
  lowMax: number;
  mediumMax: number;
}

export function loadPolicyThresholds(): PolicyThresholds {
  const lowMax = env.RISK_LOW_MAX;
  const mediumMax = env.RISK_MEDIUM_MAX;
  if (lowMax >= 0 && lowMax < mediumMax && mediumMax <= 100) {
    return { lowMax, mediumMax };
  }
  return { lowMax: 30, mediumMax: 70 };
}

export function classifyRiskPercentage(
  riskPercentage: number,
  thresholds: PolicyThresholds = loadPolicyThresholds(),
): { riskLevel: RiskLevel; recommendation: RiskRecommendation } {
  if (riskPercentage <= thresholds.lowMax) {
    return { riskLevel: "LOW", recommendation: "AUTOMATIC_DEPLOYMENT" };
  }
  if (riskPercentage <= thresholds.mediumMax) {
    return { riskLevel: "MEDIUM", recommendation: "MANUAL_APPROVAL" };
  }
  return { riskLevel: "HIGH", recommendation: "BLOCK_DEPLOYMENT" };
}

export function shouldPauseForPolicy(recommendation: RiskRecommendation): boolean {
  return recommendation === "MANUAL_APPROVAL" || recommendation === "BLOCK_DEPLOYMENT";
}
