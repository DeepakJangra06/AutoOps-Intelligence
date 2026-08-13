import { useEffect, useState } from "react";
import {
  Boxes,
  FolderKanban,
  Rocket,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { MOCK_DASHBOARD } from "@/data";
import { MetricCard } from "@/components/ui/MetricCard";
import { RiskScoreCard } from "@/components/ui/RiskScoreCard";
import { HealthScoreCard } from "@/components/ui/HealthScoreCard";
import { DeploymentTable } from "@/components/ui/DeploymentTable";
import { ActivityTimeline } from "@/components/ui/ActivityTimeline";
import { DeploymentSuccessChart, RiskTrendChart } from "@/components/charts/Charts";
import { LoadingState } from "@/components/states/LoadingState";
import { ErrorState } from "@/components/states/ErrorState";
import { formatRelative } from "@/lib/utils";
import { RiskLevelBadge } from "@/components/ui/Badges";

export function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 350);
    return () => window.clearTimeout(t);
  }, []);

  if (loading) return <LoadingState label="Loading dashboard…" />;
  if (error) {
    return (
      <ErrorState
        onRetry={() => {
          setError(false);
          setLoading(true);
          window.setTimeout(() => setLoading(false), 350);
        }}
      />
    );
  }

  const data = MOCK_DASHBOARD;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">Operations overview</h1>
        <p className="page-subtitle">
          Live posture across projects, deployments, risk, and self-healing.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key metrics">
        <MetricCard label="Total projects" value={data.totalProjects} icon={FolderKanban} />
        <MetricCard label="Total deployments" value={data.totalDeployments} icon={Rocket} />
        <MetricCard
          label="Successful deployments"
          value={data.successfulDeployments}
          icon={CheckCircle2}
          hint="All time (mock)"
        />
        <MetricCard
          label="Failed deployments"
          value={data.failedDeployments}
          icon={XCircle}
          hint="All time (mock)"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-3" aria-label="Risk and health">
        <RiskScoreCard
          score={data.currentRiskScore}
          level={data.currentRiskLevel}
          subtitle="Fleet-weighted current risk"
        />
        <HealthScoreCard score={data.healthScore} />
        <MetricCard
          label="Active containers"
          value={data.activeContainers}
          icon={Boxes}
          hint="Across connected clusters"
          className="lg:min-h-full"
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-2" aria-label="Trends">
        <DeploymentSuccessChart data={data.successFailureSeries} />
        <RiskTrendChart data={data.riskTrend} />
      </section>

      <section className="grid gap-4 xl:grid-cols-5" aria-label="Activity">
        <div className="panel panel-dark-shadow p-5 xl:col-span-3">
          <h2 className="mb-4 font-display text-sm font-semibold text-ink">Recent deployment activity</h2>
          <DeploymentTable deployments={data.recentDeployments} />
        </div>
        <div className="panel panel-dark-shadow p-5 xl:col-span-2">
          <h2 className="mb-4 font-display text-sm font-semibold text-ink">Activity timeline</h2>
          <ActivityTimeline items={data.recentActivity} />
        </div>
      </section>

      <section className="panel panel-dark-shadow p-5" aria-label="Self-healing">
        <h2 className="mb-4 font-display text-sm font-semibold text-ink">Recent self-healing events</h2>
        <ul className="divide-y divide-line">
          {data.recentHealing.map((event) => (
            <li key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-ink">
                  {event.action} · {event.projectName}
                </p>
                <p className="text-sm text-ink-muted">{event.reason}</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-ink-subtle">
                <RiskLevelBadge
                  level={
                    event.action === "rollback"
                      ? "high"
                      : event.action === "scale"
                        ? "medium"
                        : "low"
                  }
                />
                <time dateTime={event.triggeredAt}>{formatRelative(event.triggeredAt)}</time>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
