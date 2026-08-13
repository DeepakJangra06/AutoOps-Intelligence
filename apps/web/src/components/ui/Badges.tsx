import type { DeploymentStatus, HealthStatus, RiskLevel } from "@/types/domain";
import { cn } from "@/lib/utils";

const statusStyles: Record<DeploymentStatus, string> = {
  pending: "bg-slate-500/15 text-ink-muted ring-slate-500/30",
  running: "bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/30",
  success: "bg-success/15 text-emerald-800 dark:text-success ring-success/30",
  failed: "bg-danger/15 text-red-800 dark:text-danger ring-danger/30",
  rolled_back: "bg-warning/15 text-amber-800 dark:text-warning ring-warning/30",
};

const labels: Record<DeploymentStatus, string> = {
  pending: "Pending",
  running: "Running",
  success: "Success",
  failed: "Failed",
  rolled_back: "Rolled back",
};

export function DeploymentStatusBadge({
  status,
  className,
}: {
  status: DeploymentStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        statusStyles[status],
        className,
      )}
    >
      {labels[status]}
    </span>
  );
}

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  const styles: Record<RiskLevel, string> = {
    low: "bg-success/15 text-emerald-800 dark:text-success ring-success/30",
    medium: "bg-warning/15 text-amber-800 dark:text-warning ring-warning/30",
    high: "bg-orange-500/15 text-orange-800 dark:text-orange-300 ring-orange-500/30",
    critical: "bg-danger/15 text-red-800 dark:text-danger ring-danger/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium uppercase tracking-wide ring-1 ring-inset",
        styles[level],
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
