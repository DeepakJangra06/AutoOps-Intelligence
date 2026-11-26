import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { AlertTriangle, FileText, Search, ShieldAlert } from "lucide-react";
import type {
  IncidentInvestigationReport,
  Project,
} from "@autoops/shared-types";
import { incidentApi, projectApi } from "@/lib/api";
import { MOCK_PROJECTS } from "@/data";

function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const severityStyles: Record<string, string> = {
  CRITICAL: "border-danger/40 bg-danger/10 text-danger",
  HIGH: "border-orange-500/40 bg-orange-500/10 text-orange-300",
  MEDIUM: "border-warning/40 bg-warning/10 text-warning",
  LOW: "border-success/40 bg-success/10 text-success",
  UNKNOWN: "border-line bg-surface-overlay text-ink-muted",
};

export function IncidentsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState(MOCK_PROJECTS[0]?.id ?? "");
  const [incidentSummary, setIncidentSummary] = useState("");
  const [affectedService, setAffectedService] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [applicationLogs, setApplicationLogs] = useState("");
  const [dockerStatus, setDockerStatus] = useState("");
  const [podStatus, setPodStatus] = useState("");
  const [report, setReport] = useState<IncidentInvestigationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    projectApi
      .list()
      .then((items) => {
        if (items.length) {
          setProjects(items);
          setProjectId((current) =>
            items.some((project) => project.id === current) ? current : items[0].id,
          );
        }
      })
      .catch(() => setProjects([]));
  }, []);

  async function submitInvestigation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const result = await incidentApi.investigate({
        projectId,
        incidentSummary,
        affectedService: affectedService.trim() || undefined,
        occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
        symptoms: splitLines(symptoms),
        applicationLogs: splitLines(applicationLogs),
        dockerContainerStatus: splitLines(dockerStatus),
        kubernetesPodStatus: splitLines(podStatus),
      });
      setReport(result);
    } catch (requestError: unknown) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Incident investigation could not be completed.",
      );
    } finally {
      setLoading(false);
    }
  }

  const availableProjects = projects.length > 0 ? projects : MOCK_PROJECTS;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">AI Incident Investigation</h1>
        <p className="page-subtitle">
          Correlate monitoring telemetry, supplied logs and runtime status, deployment history, and prior rollbacks.
          Reports are advisory; recovery actions are never executed.
        </p>
      </header>

      <section className="panel panel-dark-shadow p-5">
        <form className="space-y-4" onSubmit={submitInvestigation}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1.5 block text-ink-muted">Project</span>
              <select
                className="input-field w-full"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                required
              >
                {availableProjects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1.5 block text-ink-muted">Affected service</span>
              <input
                className="input-field w-full"
                value={affectedService}
                onChange={(event) => setAffectedService(event.target.value)}
                placeholder="API, worker, payments service..."
                maxLength={256}
              />
            </label>
          </div>

          <label className="block text-sm">
            <span className="mb-1.5 block text-ink-muted">Incident summary</span>
            <textarea
              className="input-field min-h-24 w-full"
              value={incidentSummary}
              onChange={(event) => setIncidentSummary(event.target.value)}
              placeholder="Describe the incident and its impact..."
              maxLength={8000}
              required
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1.5 block text-ink-muted">Incident time (optional)</span>
              <input
                className="input-field w-full"
                type="datetime-local"
                value={occurredAt}
                onChange={(event) => setOccurredAt(event.target.value)}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1.5 block text-ink-muted">Reported symptoms (one per line)</span>
              <textarea
                className="input-field min-h-24 w-full"
                value={symptoms}
                onChange={(event) => setSymptoms(event.target.value)}
                placeholder={"Elevated 5xx responses\nRequests timing out"}
              />
            </label>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <EvidenceInput
              label="Application logs (one line per entry)"
              value={applicationLogs}
              onChange={setApplicationLogs}
              placeholder={"2026-11-26T10:42:00Z ERROR request timeout\n"}
            />
            <EvidenceInput
              label="Docker container status (optional, one entry per line)"
              value={dockerStatus}
              onChange={setDockerStatus}
              placeholder={"api-1: running, 3 restarts\n"}
            />
            <EvidenceInput
              label="Kubernetes pod status (optional, one entry per line)"
              value={podStatus}
              onChange={setPodStatus}
              placeholder={"api-7d9f: CrashLoopBackOff, 4 restarts\n"}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-subtle">
              Monitoring and recorded deployment history are collected automatically. Container and pod details
              are operator-provided because no live Docker/Kubernetes status connector is configured.
            </p>
            <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={loading || !projectId}>
              <Search className="h-4 w-4" aria-hidden />
              {loading ? "Investigating..." : "Investigate incident"}
            </button>
          </div>
        </form>
      </section>

      {error ? (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {report ? <InvestigationReport report={report} /> : null}
    </div>
  );
}

function EvidenceInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-ink-muted">{label}</span>
      <textarea
        className="input-field min-h-28 w-full font-mono text-xs"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

function InvestigationReport({ report }: { report: IncidentInvestigationReport }) {
  const health = report.evidence.metrics.health;
  const prometheus = report.evidence.metrics.prometheus;

  return (
    <div className="space-y-5">
      <section className="panel panel-dark-shadow space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-subtle">Investigation report · {report.model}</p>
            <h2 className="mt-1 font-display text-lg font-semibold text-ink">{report.incidentSummary}</h2>
            <p className="mt-1 text-sm text-ink-muted">Affected service: {report.affectedService}</p>
          </div>
          <span className={`rounded-md border px-3 py-1 text-xs font-bold ${severityStyles[report.severity]}`}>
            {report.severity}
          </span>
        </div>
        <div className="rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-ink-muted">
          <strong className="text-ink">Confidence: {(report.confidence * 100).toFixed(0)}%.</strong>{" "}
          {report.uncertainty}
        </div>
        <div className="flex items-start gap-2 rounded-md border border-line p-3 text-xs text-ink-muted">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          All causes below are hypotheses, not confirmed root causes. Recommendations are not executed.
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <ReportList title="Observed symptoms and anomalies" items={report.observedSymptoms} icon={<AlertTriangle className="h-4 w-4" />} />
        <ReportList title="Relevant log evidence" items={report.relevantLogEvidence} icon={<FileText className="h-4 w-4" />} />
      </section>

      <section className="panel panel-dark-shadow p-5">
        <h3 className="font-display text-sm font-semibold text-ink">Possible root causes · hypotheses</h3>
        {report.possibleRootCauses.length ? (
          <ul className="mt-3 space-y-3">
            {report.possibleRootCauses.map((cause, index) => (
              <li key={`${cause.hypothesis}-${index}`} className="rounded-md border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{cause.hypothesis}</span>
                  <span className="text-xs text-ink-subtle">
                    Hypothesis · {(cause.confidence * 100).toFixed(0)}% confidence
                  </span>
                </div>
                {cause.supportingEvidence.length ? (
                  <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-ink-muted">
                    {cause.supportingEvidence.map((item, evidenceIndex) => <li key={evidenceIndex}>{item}</li>)}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-warning">No matching evidence citation; treat as speculative.</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-muted">Available evidence does not support a specific cause hypothesis.</p>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <ReportList title="Recommended recovery actions (not executed)" items={report.recommendedRecoveryActions} />
        <ReportList title="Verification steps" items={report.verificationSteps} />
      </section>

      <section className="panel panel-dark-shadow space-y-4 p-5">
        <h3 className="font-display text-sm font-semibold text-ink">Collected evidence</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Health score" value={health ? `${health.healthScore}/100` : "Unavailable"} />
          <Metric label="Error rate" value={health ? `${health.errorRate}%` : "Unavailable"} />
          <Metric label="Latency" value={health ? `${health.latencyMs} ms` : "Unavailable"} />
          <Metric label="HTTP 5xx total" value={prometheus?.http5xxErrorsTotal ?? "Unavailable"} />
          <Metric label="CPU" value={health ? `${health.cpuUsagePercent}%` : "Unavailable"} />
          <Metric label="Memory" value={health ? `${health.memoryUsagePercent}%` : "Unavailable"} />
          <Metric label="Container restarts" value={health?.containerRestarts ?? "Unavailable"} />
          <Metric label="Prior incidents" value={report.evidence.previousIncidents.length} />
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Data source status</h4>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(report.evidence.sourceAvailability).map(([source, status]) => (
              <span key={source} className="rounded bg-surface-overlay px-2 py-1 text-[11px] text-ink-muted">
                {source}: {status.replaceAll("_", " ")}
              </span>
            ))}
          </div>
        </div>

        {report.evidence.deploymentHistory.length ? (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Recent deployments</h4>
            <ul className="mt-2 space-y-2 text-xs text-ink-muted">
              {report.evidence.deploymentHistory.map((deployment) => (
                <li key={deployment.id}>
                  <span className="font-medium text-ink">{deployment.version}</span> · {deployment.status} · risk{" "}
                  {deployment.riskPercentage}% · {deployment.startedAt}
                  {deployment.failureReason ? ` · ${deployment.failureReason}` : ""}
                  {deployment.failedSteps.map((step, index) => <p key={index} className="ml-3 mt-1">{step}</p>)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {report.warnings.length ? (
          <ul className="space-y-1 text-xs text-warning">
            {report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function ReportList({
  title,
  items,
  icon,
}: {
  title: string;
  items: string[];
  icon?: ReactNode;
}) {
  return (
    <section className="panel panel-dark-shadow p-5">
      <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
        {icon}
        {title}
      </h3>
      {items.length ? (
        <ul className="mt-3 list-inside list-disc space-y-2 text-sm text-ink-muted">
          {items.map((item, index) => <li key={`${item}-${index}`} className="break-words">{item}</li>)}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-subtle">No evidence available.</p>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-line bg-surface-overlay/30 p-3">
      <p className="text-[11px] uppercase text-ink-subtle">{label}</p>
      <p className="mt-1 font-mono text-sm text-ink">{value}</p>
    </div>
  );
}
