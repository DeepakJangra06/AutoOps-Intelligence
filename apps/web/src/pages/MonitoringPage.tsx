import { MOCK_MONITORING, MOCK_DASHBOARD } from "@/data";
import { MetricCard } from "@/components/ui/MetricCard";
import { HealthBadge } from "@/components/ui/Badges";
import { HealthScoreCard } from "@/components/ui/HealthScoreCard";
import { DeploymentSuccessChart } from "@/components/charts/Charts";
import { Activity, Cpu, MemoryStick, Timer, AlertTriangle, RotateCcw } from "lucide-react";

const icons = [Activity, AlertTriangle, Timer, Cpu, MemoryStick, RotateCcw];

export function MonitoringPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">Monitoring</h1>
        <p className="page-subtitle">Runtime signals across deployed applications (mock telemetry).</p>
      </header>

      <section className="grid gap-4 lg:grid-cols-4">
        <HealthScoreCard score={MOCK_DASHBOARD.healthScore} className="lg:col-span-1" />
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-3">
          {MOCK_MONITORING.map((metric, index) => {
            const Icon = icons[index % icons.length];
            return (
              <article key={metric.name} className="panel panel-dark-shadow p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-ink-subtle">{metric.name}</p>
                    <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
                      {metric.value}
                      <span className="ml-1 text-sm font-normal text-ink-muted">{metric.unit}</span>
                    </p>
                  </div>
                  <Icon className="h-4 w-4 text-brand" aria-hidden />
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <HealthBadge status={metric.status} />
                  <span
                    className={`text-xs tabular-nums ${
                      metric.trend >= 0 ? "text-warning" : "text-success"
                    }`}
                  >
                    {metric.trend > 0 ? "+" : ""}
                    {metric.trend}%
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <DeploymentSuccessChart data={MOCK_DASHBOARD.successFailureSeries} />

      <section className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Active containers" value={MOCK_DASHBOARD.activeContainers} icon={Activity} />
        <MetricCard label="Open incidents" value={2} hint="Mock" icon={AlertTriangle} />
        <MetricCard label="Avg recovery time" value="4.2m" hint="Self-heal MTTR" icon={Timer} />
      </section>
    </div>
  );
}
