import type {
  HealingAction,
  HealingTriggerType,
  SelfHealingRuleConfig,
} from "@autoops/shared-types";

export const DEFAULT_SELF_HEALING_RULES: SelfHealingRuleConfig[] = [
  {
    id: "rule_error_rate_rollback",
    name: "Rollback on High Error Rate",
    triggerType: "ERROR_RATE",
    comparator: ">",
    threshold: 10.0, // 10%
    action: "ROLLBACK_DEPLOYMENT",
    cooldownSeconds: 300,
    enabled: true,
  },
  {
    id: "rule_container_restarts",
    name: "Restart Container on Crash Loop",
    triggerType: "CONTAINER_RESTARTS",
    comparator: ">",
    threshold: 2.0, // > 2 restarts
    action: "RESTART_CONTAINER",
    cooldownSeconds: 180,
    enabled: true,
  },
  {
    id: "rule_high_cpu_scale_up",
    name: "Scale Up on Sustained CPU Pressure",
    triggerType: "CPU_USAGE",
    comparator: ">",
    threshold: 80.0, // 80% CPU
    action: "SCALE_UP",
    cooldownSeconds: 300,
    enabled: true,
  },
  {
    id: "rule_low_health_score",
    name: "Rollback on Critical Low Health Score",
    triggerType: "HEALTH_SCORE",
    comparator: "<",
    threshold: 40.0, // health score < 40
    action: "ROLLBACK_DEPLOYMENT",
    cooldownSeconds: 300,
    enabled: true,
  },
  {
    id: "rule_high_memory_manual",
    name: "Require Manual Intervention on Memory Exhaustion",
    triggerType: "MEMORY_USAGE",
    comparator: ">",
    threshold: 90.0, // 90% RAM
    action: "REQUIRE_MANUAL_INTERVENTION",
    cooldownSeconds: 600,
    enabled: true,
  },
];

export class SelfHealingRulesManager {
  private rulesByProject: Map<string, SelfHealingRuleConfig[]> = new Map();

  /**
   * Retrieves active self-healing rules for a project (or default rules if custom rules unconfigured).
   */
  getRules(projectId: string): SelfHealingRuleConfig[] {
    if (!this.rulesByProject.has(projectId)) {
      this.rulesByProject.set(
        projectId,
        DEFAULT_SELF_HEALING_RULES.map((r) => ({ ...r })),
      );
    }
    return this.rulesByProject.get(projectId)!;
  }

  /**
   * Updates rule threshold or config for a project.
   */
  updateRules(projectId: string, updatedRules: SelfHealingRuleConfig[]): SelfHealingRuleConfig[] {
    const validated = updatedRules.map((rule) => {
      if (rule.threshold < 0) {
        throw new Error(`Rule threshold for ${rule.name} must be non-negative.`);
      }
      return { ...rule };
    });
    this.rulesByProject.set(projectId, validated);
    return validated;
  }

  /**
   * Evaluates if a trigger metric value violates a rule.
   */
  evaluateCondition(value: number, comparator: string, threshold: number): boolean {
    switch (comparator) {
      case ">":
        return value > threshold;
      case ">=":
        return value >= threshold;
      case "<":
        return value < threshold;
      case "<=":
        return value <= threshold;
      default:
        return value > threshold;
    }
  }
}

export const selfHealingRulesManager = new SelfHealingRulesManager();
