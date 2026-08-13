import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MOCK_PROJECTS, getMockRisk } from "@/data";
import { RiskScoreCard } from "@/components/ui/RiskScoreCard";
import { SimpleLineChart } from "@/components/charts/Charts";
import { formatDateTime } from "@/lib/utils";

export function RiskPage() {
  const [params] = useSearchParams();
  const initial = params.get("project") ?? "prj_payments";
  const [projectId, setProjectId] = useState(initial);
  const risk = useMemo(() => getMockRisk(projectId), [projectId]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Risk prediction</h1>
          <p className="page-subtitle">
            ML-assisted deployment risk scoring. Model: {risk.modelVersion}
          </p>
        </div>
        <label className="block text-sm">
          <span className="mb-1.5 block text-ink-muted">Project</span>
          <select
            className="input-field min-w-[14rem]"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            {MOCK_PROJECTS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </header>

      <section className="grid gap-4 lg:grid-cols-3">
        <RiskScoreCard
          score={risk.score}
          level={risk.level}
          title={risk.projectName}
          subtitle={`Assessed ${formatDateTime(risk.assessedAt)}`}
        />
        <article className="panel panel-dark-shadow p-5 lg:col-span-2">
          <h2 className="font-display text-sm font-semibold text-ink">Contributing factors</h2>
          <ul className="mt-4 space-y-4">
            {risk.factors.map((factor) => (
              <li key={factor.name}>
                <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-ink">{factor.name}</span>
                  <span className="tabular-nums text-ink-muted">
                    {(factor.impact * 100).toFixed(0)}% impact
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-overlay">
                  <div
                    className="h-full rounded-full bg-warning"
                    style={{ width: `${factor.impact * 100}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">{factor.explanation}</p>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <SimpleLineChart title="Risk score history" data={risk.history} dataKey="score" />
    </div>
  );
}
