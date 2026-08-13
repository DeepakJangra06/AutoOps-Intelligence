import type { RiskLevel } from "@/types/domain";
import { cn } from "@/lib/utils";
import { RiskLevelBadge } from "@/components/ui/Badges";

interface RiskScoreCardProps {
  score: number;
  level: RiskLevel;
  title?: string;
  subtitle?: string;
  className?: string;
}

function ringColor(level: RiskLevel): string {
  switch (level) {
    case "low":
      return "stroke-success";
    case "medium":
      return "stroke-warning";
    case "high":
      return "stroke-orange-500";
    case "critical":
      return "stroke-danger";
  }
}

export function RiskScoreCard({
  score,
  level,
  title = "Deployment risk",
  subtitle,
  className,
}: RiskScoreCardProps) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(score, 100) / 100) * circumference;

  return (
    <article className={cn("panel panel-dark-shadow p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-ink">{title}</h2>
          {subtitle ? <p className="mt-1 text-xs text-ink-muted">{subtitle}</p> : null}
        </div>
        <RiskLevelBadge level={level} />
      </div>
      <div className="mt-4 flex items-center justify-center">
        <div className="relative h-36 w-36" role="img" aria-label={`Risk score ${score} out of 100, ${level}`}>
          <svg className="-rotate-90" viewBox="0 0 128 128" aria-hidden>
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              className="text-line/60"
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className={ringColor(level)}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-3xl font-semibold tabular-nums">{score}</span>
            <span className="text-xs text-ink-subtle">/ 100</span>
          </div>
        </div>
      </div>
    </article>
  );
}
