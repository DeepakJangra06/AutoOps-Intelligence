import type { HealthStatus, RiskLevel } from "@/types/domain";
import { cn } from "@/lib/utils";

export type StatusType =
  | "pending"
  | "running"
  | "success"
  | "failed"
  | "rolled_back"
  | "QUEUED"
  | "BUILDING"
  | "TESTING"
  | "RISK_ANALYSIS"
  | "APPROVAL_REQUIRED"
  | "DEPLOYING"
  | "SUCCESS"
  | "FAILED"
  | "ROLLED_BACK";

const statusStyles: Record<string, string> = {
  pending: "bg-slate-500/15 text-ink-muted ring-slate-500/30",
  running: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/30",
  success: "bg-success/15 text-emerald-800 dark:text-success ring-success/30",
  failed: "bg-danger/15 text-red-800 dark:text-danger ring-danger/30",
  rolled_back: "bg-warning/15 text-amber-800 dark:text-warning ring-warning/30",
  QUEUED: "bg-slate-500/15 text-ink-muted ring-slate-500/30",
  BUILDING: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/30",
  TESTING: "bg-purple-500/15 text-purple-700 dark:text-purple-300 ring-purple-500/30",
  RISK_ANALYSIS: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 ring-indigo-500/30",
  APPROVAL_REQUIRED: "bg-amber-500/15 text-amber-800 dark:text-warning ring-amber-500/30",
  DEPLOYING: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/30",
  SUCCESS: "bg-success/15 text-emerald-800 dark:text-success ring-success/30",
  FAILED: "bg-danger/15 text-red-800 dark:text-danger ring-danger/30",
  ROLLED_BACK: "bg-warning/15 text-amber-800 dark:text-warning ring-warning/30",
};

const labels: Record<string, string> = {
  pending: "Pending",
  running: "Running",
  success: "Success",
  failed: "Failed",
  rolled_back: "Rolled back",
  QUEUED: "Queued",
  BUILDING: "Building",
  TESTING: "Testing",
  RISK_ANALYSIS: "Risk Analysis",
  APPROVAL_REQUIRED: "Approval Required",
  DEPLOYING: "Deploying",
  SUCCESS: "Success",
  FAILED: "Failed",
  ROLLED_BACK: "Rolled Back",
};

export function DeploymentStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const style = statusStyles[status] || statusStyles.pending;
  const label = labels[status] || status;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        style,
        className,
      )}
    >
      {label}
    </span>
  );
}

export function RiskLevelBadge({ level }: { level: RiskLevel | string }) {
  const key = String(level).toLowerCase() as RiskLevel;
  const styles: Record<RiskLevel, string> = {
    low: "bg-success/15 text-emerald-800 dark:text-success ring-success/30",
    medium: "bg-warning/15 text-amber-800 dark:text-warning ring-warning/30",
    high: "bg-orange-500/15 text-orange-800 dark:text-orange-300 ring-orange-500/30",
    critical: "bg-danger/15 text-red-800 dark:text-danger ring-danger/30",
  };
  const style = styles[key] || styles.low;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium uppercase tracking-wide ring-1 ring-inset",
        style,
      )}
    >
      {level}
    </span>
  );
}

export function HealthBadge({ status }: { status: HealthStatus }) {
  const styles: Record<HealthStatus, string> = {
    healthy: "bg-success/15 text-emerald-800 dark:text-success",
    degraded: "bg-warning/15 text-amber-800 dark:text-warning",
    unhealthy: "bg-danger/15 text-red-800 dark:text-danger",
    unknown: "bg-slate-500/15 text-ink-muted",
  };
  return (
    <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-medium capitalize", styles[status])}>
      {status}
    </span>
  );
}
