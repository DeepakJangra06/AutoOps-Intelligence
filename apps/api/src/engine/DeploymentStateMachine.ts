import type { DeploymentStatus } from "@autoops/shared-types";
import { AppError } from "../utils/AppError.js";

export class DeploymentStateMachine {
  private static readonly ALLOWED_TRANSITIONS: Record<DeploymentStatus, DeploymentStatus[]> = {
    QUEUED: ["BUILDING", "FAILED"],
    BUILDING: ["TESTING", "FAILED"],
    TESTING: ["RISK_ANALYSIS", "FAILED"],
    RISK_ANALYSIS: ["APPROVAL_REQUIRED", "DEPLOYING", "FAILED"],
    APPROVAL_REQUIRED: ["DEPLOYING", "FAILED"],
    DEPLOYING: ["SUCCESS", "FAILED"],
    SUCCESS: ["ROLLED_BACK"],
    FAILED: ["ROLLED_BACK"],
    ROLLED_BACK: [],
  };

  /**
   * Validates whether a state transition from `currentStatus` to `nextStatus` is allowed.
   */
  public static canTransition(currentStatus: DeploymentStatus, nextStatus: DeploymentStatus): boolean {
    if (currentStatus === nextStatus) return true;
    const allowed = this.ALLOWED_TRANSITIONS[currentStatus] || [];
    return allowed.includes(nextStatus);
  }

  /**
   * Enforces a transition between states. Throws AppError(400, "INVALID_STATE_TRANSITION") if forbidden.
   */
  public static transition(currentStatus: DeploymentStatus, nextStatus: DeploymentStatus): DeploymentStatus {
    if (!this.canTransition(currentStatus, nextStatus)) {
      throw new AppError(
        400,
        "INVALID_STATE_TRANSITION",
        `Cannot transition deployment status from '${currentStatus}' to '${nextStatus}'. Allowed target states: [${(
          this.ALLOWED_TRANSITIONS[currentStatus] || []
        ).join(", ")}]`,
      );
    }
    return nextStatus;
  }

  /**
   * Returns list of allowed next statuses from current status.
   */
  public static getAllowedNextStates(currentStatus: DeploymentStatus): DeploymentStatus[] {
    return [...(this.ALLOWED_TRANSITIONS[currentStatus] || [])];
  }
}
