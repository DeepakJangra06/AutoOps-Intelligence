import { cn } from "@/lib/utils";
import { Activity } from "lucide-react";

interface HealthScoreCardProps {
  score: number;
  title?: string;
  subtitle?: string;
  className?: string;
}

export function HealthScoreCard({
  score,
  title = "Application health",
  subtitle = "Composite across monitored services",
  className,
}: HealthScoreCardProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const tone =
    clamped >= 80 ? "bg-success" : clamped >= 60 ? "bg-warning" : "bg-danger";

  return (
    <article className={cn("panel panel-dark-shadow p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-xs text-ink-muted">{subtitle}</p>
        </div>
        <span className="rounded-lg bg-brand/10 p-2 text-brand" aria-hidden>
          <Activity className="h-5 w-5" />
        </span>
      </div>
      <p className="mt-6 font-display text-4xl font-semibold tabular-nums text-ink">
        {clamped}
        <span className="text-lg text-ink-subtle">%</span>
      </p>
      <div
        className="mt-4 h-2 overflow-hidden rounded-full bg-surface-overlay"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Health score"
      >
        <div className={cn("h-full rounded-full transition-all", tone)} style={{ width: `${clamped}%` }} />
      </div>
    </article>
  );
}
