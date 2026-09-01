import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  ApplicationHealthRecord,
  Project,
  ProjectHealthSummary,
  PrometheusMetrics,
} from "@autoops/shared-types";
import { monitoringApi, projectApi } from "@/lib/api";
import { MOCK_DASHBOARD, MOCK_PROJECTS } from "@/data";
import { MetricCard } from "@/components/ui/MetricCard";
import { HealthBadge } from "@/components/ui/Badges";
import { HealthScoreCard } from "@/components/ui/HealthScoreCard";
import { SimpleLineChart } from "@/components/charts/Charts";
import {
  Activity,
  Cpu,
  MemoryStick,
  Timer,
  AlertTriangle,
  RotateCcw,
  Radio,
  Layers,
} from "lucide-react";

export function MonitoringPage() {
  const [params] = useSearchParams();
  const initial = params.get("project") ?? "prj_payments";
  const [projectId, setProjectId] = useState(initial);
  const [projects, setProjects] = useState<Project[]>([]);

  const [healthSummary, setHealthSummary] = useState<ProjectHealthSummary | null>(null);
  const [metrics, setMetrics] = useState<PrometheusMetrics | null>(null);
  const [history, setHistory] = useState<ApplicationHealthRecord[]>([]);


  // Fetch project list
  useEffect(() => {
    projectApi
      .list()
      .then((data) => {
        if (data && data.length > 0) setProjects(data);
      })
      .catch(() => {});
  }, []);

  // Fetch monitoring data for selected project
  useEffect(() => {
    async function loadMonitoringData() {
      try {
        const [sum, met, hist] = await Promise.all([
          monitoringApi.getHealth(projectId),
          monitoringApi.getMetrics(projectId),
          monitoringApi.getHealthHistory(projectId, 20),
        ]);
        setHealthSummary(sum);
        setMetrics(met);
        setHistory(hist);
      } catch {
        // Fallback to local mock data if API unavailable
        setHealthSummary(null);
        setMetrics(null);
        setHistory([]);
      }
    }

    loadMonitoringData();
  }, [projectId]);

  const isMock = healthSummary ? healthSummary.isMock : true;
  const healthScore = healthSummary ? healthSummary.currentHealth.healthScore : MOCK_DASHBOARD.healthScore;

  // Chart data series derived from health history
  const errorRateSeries = history.map((h) => ({
    at: new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    rate: h.errorRate,
  }));

  const latencySeries = history.map((h) => ({
    at: new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    latency: h.latency,
  }));

  const cpuSeries = history.map((h) => ({
    at: new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    cpu: h.cpuUsage,
  }));

  const memorySeries = history.map((h) => ({
    at: new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    memory: h.memoryUsage,
  }));

  const healthScoreSeries = history.map((h) => ({
    at: new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    score: h.healthScore,
  }));

  return (
    <div className="space-y-6">
      {/* Header & Data Source Indicator */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isMock
                  ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              {isMock ? "MOCK MONITORING" : "PROMETHEUS LIVE"}
            </span>
          </div>

          <h1 className="page-title">Application Monitoring</h1>
          <p className="page-subtitle">
            Prometheus runtime telemetry, resource metrics, and real-time health score calculation.
          </p>
        </div>

        <label className="block text-sm">
          <span className="mb-1.5 block text-ink-muted">Target Project</span>
          <select
            className="input-field min-w-[14rem]"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            {projects.length > 0
              ? projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              : MOCK_PROJECTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
          </select>
        </label>
      </header>

      {/* Top Metric Overview */}
      <section className="grid gap-4 lg:grid-cols-4">
        <HealthScoreCard score={healthScore} className="lg:col-span-1" />

        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-3">
          <MetricPanel
            title="CPU Usage"
            value={metrics ? `${(metrics.cpuUsageRatio * 100).toFixed(1)}%` : "32.4%"}
            unit="utilization"
            status={healthSummary?.status ?? "healthy"}
            icon={Cpu}
          />
          <MetricPanel
            title="Memory Usage"
            value={metrics ? `${metrics.memoryUsagePercent.toFixed(1)}%` : "58.2%"}
            unit="allocation"
            status={healthSummary?.status ?? "healthy"}
            icon={MemoryStick}
          />
          <MetricPanel
            title="Response Latency"
            value={metrics ? `${metrics.responseLatencyMs}ms` : "64ms"}
            unit="p95 average"
            status={healthSummary?.status ?? "healthy"}
            icon={Timer}
          />
          <MetricPanel
            title="HTTP Requests Total"
            value={metrics ? metrics.requestCountTotal.toLocaleString() : "14,250"}
            unit="served"
            status="healthy"
            icon={Activity}
          />
          <MetricPanel
            title="HTTP 5xx Server Errors"
            value={metrics ? metrics.http5xxErrorsTotal.toString() : "0"}
            unit="error rate"
            status={metrics && metrics.http5xxErrorsTotal > 5 ? "degraded" : "healthy"}
            icon={AlertTriangle}
          />
          <MetricPanel
            title="Container Restarts"
            value={metrics ? metrics.containerRestartsTotal.toString() : "0"}
            unit="restarts"
            status={metrics && metrics.containerRestartsTotal > 0 ? "degraded" : "healthy"}
            icon={RotateCcw}
          />
        </div>
      </section>

      {/* Health Formula Explanation Banner */}
      <div className="rounded-lg border border-line bg-surface/50 p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold text-ink flex items-center gap-2">
            <Layers className="h-4 w-4 text-brand" />
            Configurable Health Score System Formula
          </span>
          <span className="font-mono text-ink-subtle">
            {healthSummary?.scoringFormula ?? "100 - Penalties(Errors + Latency + Resources + Restarts)"}
          </span>
        </div>
        <p className="text-ink-subtle">
          Health Score starts at 100 and deducts points based on error rate (4x multiplier), response latency excess (&gt;100ms), high resource utilization, and container crashes.
        </p>
      </div>

      {/* 5 Time-Series Telemetry Charts */}
      <section className="space-y-6">
        <h2 className="font-display text-base font-semibold text-ink">
          Runtime Telemetry Charts & Time-Series History
        </h2>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Chart 1: Error Rate */}
          <SimpleLineChart
            title="HTTP Error Rate (%)"
            data={errorRateSeries.length > 0 ? errorRateSeries : MOCK_DASHBOARD.successFailureSeries.map(d => ({ at: d.date, rate: d.failed }))}
            dataKey="rate"
          />

          {/* Chart 2: Response Latency */}
          <SimpleLineChart
            title="Response Latency (ms)"
            data={latencySeries.length > 0 ? latencySeries : MOCK_DASHBOARD.successFailureSeries.map(d => ({ at: d.date, latency: 45 + d.failed * 10 }))}
            dataKey="latency"
          />

          {/* Chart 3: CPU Usage */}
          <SimpleLineChart
            title="CPU Usage (%)"
            data={cpuSeries.length > 0 ? cpuSeries : MOCK_DASHBOARD.successFailureSeries.map(d => ({ at: d.date, cpu: 25 + d.success * 2 }))}
            dataKey="cpu"
          />

          {/* Chart 4: Memory Usage */}
          <SimpleLineChart
            title="Memory Usage (%)"
            data={memorySeries.length > 0 ? memorySeries : MOCK_DASHBOARD.successFailureSeries.map(d => ({ at: d.date, memory: 40 + d.success * 3 }))}
            dataKey="memory"
          />
        </div>

        {/* Chart 5: Overall Health Score */}
        <SimpleLineChart
          title="Application Health Score Over Time (0 - 100)"
          data={healthScoreSeries.length > 0 ? healthScoreSeries : MOCK_DASHBOARD.successFailureSeries.map(d => ({ at: d.date, score: 95 - d.failed * 5 }))}
          dataKey="score"
        />
      </section>

      {/* Summary KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Active containers" value={MOCK_DASHBOARD.activeContainers} icon={Activity} />
        <MetricCard label="Open incidents" value={0} hint="Real-time audit" icon={AlertTriangle} />
        <MetricCard label="Avg recovery time" value="4.2m" hint="Self-healing MTTR" icon={Timer} />
      </section>
    </div>
  );
}

function MetricPanel({
  title,
  value,
  unit,
  status,
  icon: Icon,
}: {
  title: string;
  value: string;
  unit: string;
  status: "healthy" | "degraded" | "unhealthy";
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <article className="panel panel-dark-shadow p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-ink-subtle">{title}</p>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-ink">
            {value}
            <span className="ml-1 text-xs font-normal text-ink-muted">{unit}</span>
          </p>
        </div>
        <Icon className="h-4 w-4 text-brand" />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <HealthBadge status={status} />
      </div>
    </article>
  );
}
