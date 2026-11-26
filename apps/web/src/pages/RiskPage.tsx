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
  const recommendation = liveRisk ? liveRisk.recommendation : (riskScore > 70 ? "BLOCK_DEPLOYMENT" : riskScore > 30 ? "MANUAL_APPROVAL" : "AUTOMATIC_DEPLOYMENT");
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
          {liveRisk ? (
            <p className="mt-1 text-[11px] text-ink-subtle">
              Policy bands: Low 0-{liveRisk.policyThresholds.lowMax}%, Medium {liveRisk.policyThresholds.lowMax + 1}-{liveRisk.policyThresholds.mediumMax}%, High {liveRisk.policyThresholds.mediumMax + 1}-100%.
            </p>
          ) : null}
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
          <span className="block text-[10px] uppercase text-ink-subtle">Score margin</span>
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
          <h2 className="font-display text-sm font-semibold text-ink">Model Feature Information</h2>
          <ul className="mt-4 space-y-4">
            {factors.map((factor) => (
              <li key={factor.name}>
                <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-ink">{factor.name}</span>
                  {"source" in factor && factor.source === "model_importance" && factor.impact !== null ? (
                    <span className="tabular-nums font-mono text-ink-muted">
                      {(factor.impact * 100).toFixed(0)}% model importance
                    </span>
                  ) : (
                    <span className="text-xs text-ink-subtle">Importance unavailable</span>
                  )}
                </div>
                {"source" in factor && factor.source === "model_importance" && factor.impact !== null ? (
                  <div className="h-2 overflow-hidden rounded-full bg-surface-overlay">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${factor.impact * 100}%` }} />
                  </div>
                ) : null}
                <p className="mt-1.5 text-xs text-ink-muted">{factor.explanation}</p>
              </li>
            ))}
          </ul>
        </article>
      </section>

      {liveRisk?.llmExplanation ? (
        <section className="panel panel-dark-shadow space-y-5 p-5">
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">LLM-generated explanation</h2>
            <p className="mt-2 text-sm text-ink-muted">{liveRisk.llmExplanation.explanation}</p>
            <p className="mt-2 text-[11px] text-ink-subtle">
              This explanation does not change the ML score, risk category, or policy action.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">Model evidence</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-ink-muted">
                {liveRisk.llmExplanation.observedEvidence.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">LLM hypotheses (not measured)</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-ink-muted">
                {liveRisk.llmExplanation.llmHypotheses.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
            <div className="md:col-span-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">LLM contributing-factor analysis</h3>
              <ul className="mt-2 space-y-2 text-xs text-ink-muted">
                {liveRisk.llmExplanation.contributingFactors.map((factor, index) => (
                  <li key={`${factor.factor}-${index}`}>
                    <span className="font-medium text-ink">{factor.factor}</span>
                    {" - "}
                    <span>{factor.evidence}</span>
                    <span className="ml-2 text-ink-subtle">
                      {factor.isObservedEvidence ? "Model evidence" : "LLM hypothesis"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">Suggested tests</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-ink-muted">
                {liveRisk.llmExplanation.suggestedTests.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">Deployment precautions</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-ink-muted">
                {liveRisk.llmExplanation.deploymentPrecautions.map((item, index) => <li key={index}>{item}</li>)}
              </ul>
            </div>
          </div>
          {liveRisk.llmExplanation.warnings.length > 0 ? (
            <p className="text-xs text-warning">
              {liveRisk.llmExplanation.warnings.join(" ")}
            </p>
          ) : null}
        </section>
      ) : liveRisk?.explanationUnavailableReason ? (
        <section className="panel p-4 text-sm text-warning">
          Prediction is available, but its LLM explanation could not be generated: {liveRisk.explanationUnavailableReason}
        </section>
      ) : null}

      <SimpleLineChart title="Historical Risk Score Trend" data={historyData} dataKey="score" />
    </div>
  );
}
