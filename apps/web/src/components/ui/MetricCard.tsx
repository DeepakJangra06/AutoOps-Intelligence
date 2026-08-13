import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  trend?: { value: number; label?: string };
  className?: string;
}

export function MetricCard({ label, value, hint, icon: Icon, trend, className }: MetricCardProps) {
  return (
    <article
      className={cn("panel panel-dark-shadow p-4 sm:p-5", className)}
      aria-label={`${label}: ${value}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">{label}</p>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-ink sm:text-3xl">
            {value}
          </p>
        </div>
        {Icon ? (
          <span className="rounded-lg bg-brand/10 p-2 text-brand" aria-hidden>
            <Icon className="h-5 w-5" />
          </span>
        ) : null}
      </div>
      {(hint || trend) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {trend ? (
            <span
              className={cn(
                "font-medium tabular-nums",
                trend.value >= 0 ? "text-success" : "text-danger",
              )}
            >
              {trend.value > 0 ? "+" : ""}
              {trend.value}%
              {trend.label ? ` ${trend.label}` : ""}
            </span>
          ) : null}
          {hint ? <span>{hint}</span> : null}
        </div>
      )}
    </article>
  );
}
