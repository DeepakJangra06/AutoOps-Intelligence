import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { DeploymentRiskDetails, Project } from "@autoops/shared-types";
import { deploymentApi, projectApi } from "@/lib/api";
import { MOCK_PROJECTS, getMockRisk } from "@/data";
import { RiskScoreCard } from "@/components/ui/RiskScoreCard";
import { SimpleLineChart } from "@/components/charts/Charts";
import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";


export function RiskPage() {
  const [params] = useSearchParams();
  const initial = params.get("project") ?? "prj_payments";
  const [projectId, setProjectId] = useState(initial);
  const [projects, setProjects] = useState<Project[]>([]);
  const [liveRisk, setLiveRisk] = useState<DeploymentRiskDetails | null>(null);

  const fallbackRisk = useMemo(() => getMockRisk(projectId), [projectId]);

  useEffect(() => {
    projectApi
      .list()
      .then((data) => {
        if (data && data.length > 0) setProjects(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    deploymentApi
      .list({ projectId })
      .then(async (deployments) => {
        if (deployments && deployments.length > 0) {
          const latest = deployments[0];
          const riskDetails = await deploymentApi.getRisk(latest.id);
          setLiveRisk(riskDetails);
        } else {
          setLiveRisk(null);
        }
      })
      .catch(() => {
        setLiveRisk(null);
      });
  }, [projectId]);

  const riskScore = liveRisk ? liveRisk.prediction.riskPercentage : fallbackRisk.score;
  const riskLevel = liveRisk ? (liveRisk.prediction.riskLevel.toLowerCase() as "low" | "medium" | "high") : fallbackRisk.level;
  const confidence = liveRisk ? liveRisk.confidence : 0.88;
  const recommendation = liveRisk ? liveRisk.recommendation : (riskScore >= 70 ? "BLOCK_DEPLOYMENT" : riskScore >= 35 ? "MANUAL_APPROVAL" : "AUTOMATIC_DEPLOYMENT");
  const modelVersion = liveRisk ? liveRisk.prediction.modelVersion : fallbackRisk.modelVersion;
  const factors = liveRisk ? liveRisk.contributingFactors : fallbackRisk.factors;
  const historyData = liveRisk && liveRisk.historicalRisk.length > 0
    ? liveRisk.historicalRisk.map((h) => ({ at: h.version, score: h.riskPercentage }))
    : fallbackRisk.history;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Deployment Risk Analysis</h1>
          <p className="page-subtitle">
            ML-assisted deployment failure prediction & automated guardrails. Active Model: {modelVersion}
          </p>
        </div>
        <label className="block text-sm">
          <span className="mb-1.5 block text-ink-muted">Project</span>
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

      {/* Decision Guardrail Banner */}
      <div
        className={`rounded-lg border p-4 text-xs flex items-center justify-between gap-4 ${
          recommendation === "BLOCK_DEPLOYMENT"
            ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
            : recommendation === "MANUAL_APPROVAL"
            ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
        }`}
      >
        <div className="flex items-center gap-3">
          {recommendation === "BLOCK_DEPLOYMENT" ? (
            <ShieldX className="h-5 w-5 shrink-0 text-rose-400" />
          ) : recommendation === "MANUAL_APPROVAL" ? (
            <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" />
          ) : (
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
          )}

          <div>
            <h3 className="font-bold text-sm">
              Policy Decision: {recommendation}
            </h3>
            <p className="mt-0.5 text-[11px] opacity-90">
              {recommendation === "BLOCK_DEPLOYMENT"
                ? "Deployment pipeline automatically blocked due to high failure risk probability."
                : recommendation === "MANUAL_APPROVAL"
                ? "Pipeline paused at gate. Manual developer approval required to proceed."
                : "Low risk detected. Automatic deployment permitted to target environment."}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="block text-[10px] uppercase text-ink-subtle">Confidence</span>
          <span className="font-mono font-bold text-sm">{(confidence * 100).toFixed(0)}%</span>
        </div>
      </div>

      <section className="grid gap-4 lg:grid-cols-3">
        <RiskScoreCard
          score={riskScore}
          level={riskLevel}
          title={liveRisk ? `Project ${projectId}` : fallbackRisk.projectName}
          subtitle={`Prediction percentage: ${riskScore}% (${riskLevel.toUpperCase()} RISK)`}
        />

        <article className="panel panel-dark-shadow p-5 lg:col-span-2">
          <h2 className="font-display text-sm font-semibold text-ink">Contributing Risk Factors</h2>
          <ul className="mt-4 space-y-4">
            {factors.map((factor) => (
              <li key={factor.name}>
                <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-ink">{factor.name}</span>
                  <span className="tabular-nums font-mono text-ink-muted">
                    {(factor.impact * 100).toFixed(0)}% impact
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-overlay">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${Math.max(5, factor.impact * 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">{factor.explanation}</p>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <SimpleLineChart title="Historical Risk Score Trend" data={historyData} dataKey="score" />
    </div>
  );
}
