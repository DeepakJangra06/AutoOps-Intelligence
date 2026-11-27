import { useEffect, useMemo, useState } from "react";
import { AlertCircle, BarChart3, Database, RefreshCw } from "lucide-react";
import { evaluationApi } from "@/lib/api";
import type { EvaluationMetric, EvaluationRun } from "@/lib/api";

const componentLabels: Record<EvaluationRun["component"], string> = {
  rag: "RAG system",
  "ml-risk": "ML risk prediction",
  incident: "Incident investigation",
  "self-healing": "Self-healing",
  infrastructure: "Infrastructure generation",
};

const metricLabels: Record<string, string> = {
  precision_at_1: "Precision@1",
  precision_at_3: "Precision@3",
  precision_at_5: "Precision@5",
  recall_at_1: "Recall@1",
  recall_at_3: "Recall@3",
  recall_at_5: "Recall@5",
  context_relevance: "Context relevance",
  answer_faithfulness: "Answer faithfulness",
  citation_file_correctness: "Citation / file correctness",
  accuracy: "Accuracy",
  precision: "Precision",
  recall: "Recall",
  f1_score: "F1-score",
  roc_auc: "ROC-AUC",
  root_cause_precision: "Root-cause precision",
  root_cause_recall: "Root-cause recall",
  root_cause_f1: "Root-cause F1",
  evidence_relevance_precision: "Evidence relevance precision",
  evidence_relevance_recall: "Evidence relevance recall",
  human_evaluator_rating: "Human evaluator rating",
  unsupported_claim_rate: "Unsupported claim rate",
  recovery_success_rate: "Recovery success rate",
  mean_time_to_recovery_seconds: "Mean time to recovery",
  false_recovery_action_rate: "False recovery action rate",
  failed_recovery_rate: "Failed recovery rate",
  policy_violation_count: "Policy violation count",
  yaml_validation_success: "YAML validation success",
  dockerfile_validation_success: "Dockerfile validation success",
  configuration_completeness: "Configuration completeness",
  manual_correction_rate: "Manual correction rate",
};

function formatMetric(value: number | null, unit: string): string {
  if (value === null) return "Not measured";
  if (unit === "ratio") return `${(value * 100).toFixed(1)}%`;
  if (unit === "rating_1_to_5") return `${value.toFixed(2)} / 5`;
  if (unit === "seconds") return `${value.toFixed(1)} s`;
  return String(value);
}

function metricName(key: string): string {
  return metricLabels[key] ?? key.replaceAll("_", " ");
}

function MetricBar({ name, metric }: { name: string; metric: EvaluationMetric }) {
  const barWidth = metric.unit === "ratio" && metric.value !== null
    ? Math.max(0, Math.min(100, metric.value * 100))
    : 0;
  return (
    <div className="rounded-lg border border-line bg-surface-overlay/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium capitalize text-ink">{metricName(name)}</p>
        <p className="shrink-0 font-mono text-sm text-ink">{formatMetric(metric.value, metric.unit)}</p>
      </div>
      {metric.unit === "ratio" ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-overlay">
          <div className="h-full rounded-full bg-brand" style={{ width: `${barWidth}%` }} />
        </div>
      ) : null}
      <p className="mt-1 text-[11px] text-ink-subtle">n = {metric.sample_count}</p>
    </div>
  );
}

export function EvaluationsPage() {
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [sourceFilter, setSourceFilter] = useState<"all" | "synthetic" | "real">("all");
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = () => {
    setLoading(true);
    setError("");
    evaluationApi.listRuns()
      .then((data) => {
        setRuns(data);
        setSelectedId((current) => data.some((run) => run.run_id === current) ? current : data[0]?.run_id ?? "");
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "Evaluation results could not be loaded.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
  }, []);

  const filteredRuns = useMemo(
    () => runs.filter((run) => sourceFilter === "all" || run.dataset.data_class === sourceFilter),
    [runs, sourceFilter],
  );
  const selectedRun = filteredRuns.find((run) => run.run_id === selectedId) ?? filteredRuns[0];
  const latestByComponent = useMemo(() => {
    const latest = new Map<string, EvaluationRun>();
    for (const run of filteredRuns) {
      if (!latest.has(run.component)) latest.set(run.component, run);
    }
    return latest;
  }, [filteredRuns]);

  useEffect(() => {
    if (selectedRun && selectedRun.run_id !== selectedId) setSelectedId(selectedRun.run_id);
  }, [selectedId, selectedRun]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">AI Evaluation Results</h1>
          <p className="page-subtitle">
            Measured component quality from labeled datasets and persisted evaluation runs. No benchmark results are prefilled.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-ink-muted">
            Dataset source{" "}
            <select
              className="input-field ml-1 py-2"
              value={sourceFilter}
              onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)}
            >
              <option value="all">All sources</option>
              <option value="synthetic">Synthetic</option>
              <option value="real">Real deployments</option>
            </select>
          </label>
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            Refresh
          </button>
        </div>
      </header>

      {error ? (
        <div role="alert" className="panel flex items-start gap-3 border border-rose-500/30 p-4 text-sm text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Latest evaluation by component">
        {(Object.keys(componentLabels) as EvaluationRun["component"][]).map((component) => {
          const latest = latestByComponent.get(component);
          const runCount = filteredRuns.filter((run) => run.component === component).length;
          return (
            <button
              type="button"
              key={component}
              onClick={() => latest && setSelectedId(latest.run_id)}
              className={`panel panel-dark-shadow p-4 text-left transition hover:border-brand/50 ${selectedRun?.run_id === latest?.run_id ? "border-brand/50" : ""}`}
              disabled={!latest}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{componentLabels[component]}</p>
                <BarChart3 className="h-4 w-4 text-brand" aria-hidden />
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                {latest ? `${runCount} run${runCount === 1 ? "" : "s"} · ${latest.dataset.data_class}` : "No runs recorded"}
              </p>
              {latest ? <p className="mt-1 text-[11px] text-ink-subtle">{new Date(latest.evaluated_at).toLocaleString()}</p> : null}
            </button>
          );
        })}
      </section>

      {loading && runs.length === 0 ? (
        <section className="panel p-8 text-center text-sm text-ink-muted">Loading saved evaluation results…</section>
      ) : filteredRuns.length === 0 ? (
        <section className="panel space-y-3 p-8 text-center">
          <Database className="mx-auto h-8 w-8 text-ink-subtle" aria-hidden />
          <h2 className="font-semibold text-ink">No evaluation results for this source</h2>
          <p className="mx-auto max-w-2xl text-sm text-ink-muted">
            Add labeled JSONL datasets under <code>evaluation/datasets/{sourceFilter === "all" ? "{synthetic|real}" : sourceFilter}/</code> and run the documented evaluation script. Results will appear here only after a successful measured run.
          </p>
          <p className="text-xs text-ink-subtle">See evaluation/README.md for dataset provenance, schemas, commands, and metric definitions.</p>
        </section>
      ) : (
        <>
          {selectedRun ? (
            <section className="panel panel-dark-shadow space-y-5 p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-ink-subtle">Selected measured run</p>
                  <h2 className="mt-1 font-display text-lg font-semibold text-ink">{componentLabels[selectedRun.component]}</h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    {selectedRun.dataset.data_class} dataset · {selectedRun.dataset.name} · {selectedRun.dataset.record_count} records
                  </p>
                </div>
                <div className="text-xs text-ink-muted md:text-right">
                  <p>{new Date(selectedRun.evaluated_at).toLocaleString()}</p>
                  <p className="mt-1 font-mono">Run {selectedRun.run_id}</p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {Object.entries(selectedRun.metrics).map(([name, value]) => (
                  <MetricBar key={name} name={name} metric={value} />
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase text-ink-subtle">
                    <tr>
                      <th className="py-2 pr-4">Metric</th>
                      <th className="py-2 pr-4">Measured value</th>
                      <th className="py-2 pr-4">Samples</th>
                      <th className="py-2">Unit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selectedRun.metrics).map(([name, value]) => (
                      <tr key={name} className="border-b border-line/70">
                        <td className="py-2 pr-4 text-ink">{metricName(name)}</td>
                        <td className="py-2 pr-4 font-mono text-ink-muted">{formatMetric(value.value, value.unit)}</td>
                        <td className="py-2 pr-4 tabular-nums text-ink-muted">{value.sample_count}</td>
                        <td className="py-2 text-ink-subtle">{value.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedRun.details.confusion_matrix ? (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-ink">Confusion matrix</h3>
                  <div className="overflow-x-auto">
                    <table className="min-w-[24rem] border-collapse text-sm">
                      <thead>
                        <tr>
                          <th className="border border-line p-2 text-left text-ink-muted">Actual \ Predicted</th>
                          {selectedRun.details.confusion_matrix.predicted_labels.map((label) => (
                            <th className="border border-line p-2 text-left text-ink" key={label}>{label.replaceAll("_", " ")}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {selectedRun.details.confusion_matrix.counts.map((row, rowIndex) => (
                          <tr key={selectedRun.details.confusion_matrix?.labels[rowIndex]}>
                            <th className="border border-line p-2 text-left text-ink">{selectedRun.details.confusion_matrix?.labels[rowIndex].replaceAll("_", " ")}</th>
                            {row.map((count, columnIndex) => <td className="border border-line p-2 font-mono text-ink-muted" key={columnIndex}>{count}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Model versions</h3>
                  <p className="mt-2 break-words text-xs text-ink">
                    {Object.entries(selectedRun.model_versions).map(([name, version]) => `${name}: ${version}`).join(" · ") || "Not recorded"}
                  </p>
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Evaluation configuration</h3>
                  <pre className="mt-2 overflow-auto text-xs text-ink">{JSON.stringify(selectedRun.configuration, null, 2)}</pre>
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Dataset fingerprint</h3>
                  <p className="mt-2 break-all font-mono text-[11px] text-ink-muted">SHA-256 {selectedRun.dataset.sha256}</p>
                  <p className="mt-1 text-[11px] text-ink-subtle">Only aggregate metrics are served to this dashboard; dataset rows are not exposed.</p>
                </div>
              </div>
            </section>
          ) : null}

          <section className="panel overflow-hidden">
            <div className="border-b border-line p-4">
              <h2 className="font-display text-sm font-semibold text-ink">Evaluation run history</h2>
              <p className="mt-1 text-xs text-ink-muted">Values are actual stored measurements. “Not measured” means the run had no usable annotations.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[42rem] text-left text-sm">
                <thead className="bg-surface-overlay/60 text-xs uppercase text-ink-subtle">
                  <tr>
                    <th className="px-4 py-3">Component</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Dataset</th>
                    <th className="px-4 py-3">Records</th>
                    <th className="px-4 py-3">Evaluated</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRuns.map((run) => (
                    <tr
                      key={run.run_id}
                      className={`cursor-pointer border-t border-line hover:bg-surface-overlay/40 ${selectedRun?.run_id === run.run_id ? "bg-brand/5" : ""}`}
                      onClick={() => setSelectedId(run.run_id)}
                    >
                      <td className="px-4 py-3 font-medium text-ink">{componentLabels[run.component]}</td>
                      <td className="px-4 py-3 capitalize text-ink-muted">{run.dataset.data_class}</td>
                      <td className="px-4 py-3 text-ink-muted">{run.dataset.name}</td>
                      <td className="px-4 py-3 tabular-nums text-ink-muted">{run.dataset.record_count}</td>
                      <td className="px-4 py-3 text-ink-muted">{new Date(run.evaluated_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
