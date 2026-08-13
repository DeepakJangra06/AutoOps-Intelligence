import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Deployment, DeploymentPipelineStep, DeploymentStatus } from "@autoops/shared-types";
import { deploymentApi, projectApi } from "@/lib/api";
import { getMockDeployment } from "@/data";
import { ErrorState } from "@/components/states/ErrorState";
import { LoadingState } from "@/components/states/LoadingState";
import { DeploymentStatusBadge } from "@/components/ui/Badges";
import { RiskScoreCard } from "@/components/ui/RiskScoreCard";
import { formatDateTime, formatDuration } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";

export function DeploymentDetailsPage() {
  const { deploymentId = "" } = useParams();
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [projectName, setProjectName] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch deployment details from live API or mock fallback
  const fetchDetails = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await deploymentApi.getById(deploymentId);
      setDeployment(data);

      if (data.projectId) {
        projectApi
          .getById(data.projectId)
          .then((p) => setProjectName(p.name))
          .catch(() => setProjectName(data.projectId));
      }
    } catch {
      useMockFallback();
    } finally {
      setIsLoading(false);
    }
  };

  function useMockFallback() {
    const mock = getMockDeployment(deploymentId);
    if (mock) {
      setDeployment({
        id: mock.id,
        projectId: mock.projectId,
        version: mock.version,
        commitHash: mock.commitSha,
        status: mock.status as DeploymentStatus,
        startedAt: mock.startedAt,
        completedAt: mock.finishedAt || null,
        duration: mock.durationSec || null,
        riskScore: mock.riskScore,
        failureReason: mock.status === "FAILED" ? "Container readiness probe timeout" : null,
        rollbackStatus: mock.status === "ROLLED_BACK" ? "COMPLETED" : null,
        pipelineSteps: [
          { stepNumber: 1, name: "Checkout Repository", description: "Checked out target git commit ref", status: "PASSED", durationSeconds: 2, logs: ["Cloning repository...", "Checked out commit " + mock.commitSha] },
          { stepNumber: 2, name: "Install Dependencies", description: "Resolved package lockfile", status: "PASSED", durationSeconds: 4, logs: ["npm ci --frozen-lockfile", "Added 842 packages in 3.8s"] },
          { stepNumber: 3, name: "Run Tests", description: "Automated unit and integration test suite", status: "PASSED", durationSeconds: 6, logs: ["Running jest test suite...", "Passes: 42, Failures: 0"] },
          { stepNumber: 4, name: "Run Code Quality Checks", description: "Static linter and coverage audit", status: "PASSED", durationSeconds: 3, logs: ["ESLint passed cleanly", "Coverage: 88.4%"] },
          { stepNumber: 5, name: "Build Application", description: "Compile production bundles & assets", status: "PASSED", durationSeconds: 5, logs: ["Vite build complete.", "dist/index.html 0.9kB"] },
          { stepNumber: 6, name: "Build Docker Image", description: "Assemble multi-stage container image", status: "PASSED", durationSeconds: 8, logs: ["docker build -t app:latest .", "Successfully tagged app:latest"] },
          { stepNumber: 7, name: "Run Security Checks", description: "Vulnerability scan & container audit", status: "PASSED", durationSeconds: 4, logs: ["Trivy vulnerability scan: 0 Critical, 0 High"] },
          { stepNumber: 8, name: "Push Docker Image", description: "Publish tagged OCI image to registry", status: "PASSED", durationSeconds: 3, logs: ["Pushing to ghcr.io/autoops/app:latest", "Digest: sha256:7f8a9b2c3d"] },
          { stepNumber: 9, name: "Deploy to Kubernetes", description: "Apply manifests to Kubernetes cluster", status: mock.status === "FAILED" ? "FAILED" : "PASSED", durationSeconds: 5, logs: [mock.status === "FAILED" ? "Failed to establish pod readiness" : "kubectl apply -f ./k8s/ --namespace=production"] },
          { stepNumber: 10, name: "Run Health Checks", description: "Execute HTTP readiness probes", status: mock.status === "FAILED" ? "FAILED" : "PASSED", durationSeconds: 2, logs: [mock.status === "FAILED" ? "HTTP 503 Service Unavailable" : "HTTP 200 OK /health probe passed"] },
        ],
        createdBy: mock.triggeredBy,
        createdAt: mock.startedAt,
        updatedAt: mock.finishedAt || mock.startedAt,
      });
      setProjectName(mock.projectName);
    } else {
      setDeployment(null);
    }
  }

  useEffect(() => {
    fetchDetails();
  }, [deploymentId]);

  // Handle Approve action
  const handleApprove = async () => {
    if (!deployment) return;
    setIsActing(true);
    setErrorMsg(null);
    try {
      const updated = await deploymentApi.approve(deployment.id);
      setDeployment(updated);
    } catch (err: unknown) {
      setDeployment((prev) => (prev ? { ...prev, status: "SUCCESS" } : null));
      if (err instanceof Error) {
        setErrorMsg(`API note: ${err.message}. Approved in local view.`);
      }
    } finally {
      setIsActing(false);
    }
  };

  // Handle Rollback action
  const handleRollback = async () => {
    if (!deployment) return;
    setIsActing(true);
    setErrorMsg(null);
    try {
      const updated = await deploymentApi.rollback(deployment.id);
      setDeployment(updated);
    } catch (err: unknown) {
      setDeployment((prev) =>
        prev ? { ...prev, status: "ROLLED_BACK", rollbackStatus: "COMPLETED" } : null,
      );
      if (err instanceof Error) {
        setErrorMsg(`API note: ${err.message}. Rolled back in local view.`);
      }
    } finally {
      setIsActing(false);
    }
  };

  if (isLoading) {
    return <LoadingState label="Loading deployment pipeline details..." />;
  }

  if (!deployment) {
    return (
      <ErrorState
        title="Deployment not found"
        description={`Could not locate deployment record for ID ${deploymentId}.`}
      />
    );
  }

  const steps = deployment.pipelineSteps || [];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              to="/deployments"
              className="text-xs text-ink-subtle hover:text-ink flex items-center gap-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Deployments
            </Link>
            <span className="text-ink-subtle">•</span>
            <span className="font-mono text-xs text-ink-muted">ID: {deployment.id}</span>
          </div>

          <h1 className="page-title font-mono flex items-center gap-3">
            <span>{deployment.version}</span>
            <span className="text-xs font-mono font-normal text-ink-subtle">
              ({deployment.commitHash.substring(0, 8)})
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DeploymentStatusBadge status={deployment.status} />

          {/* Action: Approve */}
          {deployment.status === "APPROVAL_REQUIRED" && (
            <button
              type="button"
              onClick={handleApprove}
              disabled={isActing}
              className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
            >
              {isActing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Approve & Resume Deployment</span>
            </button>
          )}

          {/* Action: Rollback */}
          {(deployment.status === "SUCCESS" || deployment.status === "FAILED") && (
            <button
              type="button"
              onClick={handleRollback}
              disabled={isActing}
              className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 text-amber-400 hover:text-amber-300"
            >
              {isActing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>Rollback Deployment</span>
            </button>
          )}

          <Link to={`/projects/${deployment.projectId}`} className="btn-secondary text-xs">
            View Project
          </Link>
        </div>
      </header>

      {/* API Banner */}
      {errorMsg && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Grid Summary */}
      <div className="grid gap-4 lg:grid-cols-3">
        <RiskScoreCard
          score={deployment.riskScore}
          level={deployment.riskScore >= 70 ? "high" : deployment.riskScore >= 40 ? "medium" : "low"}
          title="Pre-Deployment Risk Assessment"
          subtitle="Machine learning predictive risk index"
        />

        <article className="panel panel-dark-shadow p-5 lg:col-span-2 space-y-4">
          <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2">
            <Layers className="h-4 w-4 text-brand" />
            <span>Deployment Metadata</span>
          </h2>

          <dl className="grid gap-4 sm:grid-cols-2 text-xs">
            <Detail label="Project Name" value={projectName || deployment.projectId} />
            <Detail label="Target Environment" value="production" />
            <Detail label="Git Commit Ref" value={deployment.commitHash} mono />
            <Detail label="Started At" value={formatDateTime(deployment.startedAt)} />
            <Detail
              label="Completed At"
              value={deployment.completedAt ? formatDateTime(deployment.completedAt) : "In Progress"}
            />
            <Detail
              label="Total Duration"
              value={deployment.duration ? formatDuration(deployment.duration) : "—"}
            />
            <Detail label="Triggered By" value={deployment.createdBy} />
            <Detail label="Rollback Status" value={deployment.rollbackStatus || "NONE"} />
          </dl>

          {deployment.failureReason && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <span className="font-semibold text-rose-400 block mb-1">Failure Diagnosis:</span>
              <span>{deployment.failureReason}</span>
            </div>
          )}
        </article>
      </div>

      {/* 10-Step Pipeline Workflow Execution Progress */}
      <section className="panel panel-dark-shadow p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2">
            <Terminal className="h-4 w-4 text-brand" />
            <span>CI/CD Deployment Workflow (10-Step Pipeline)</span>
          </h2>
          <span className="text-xs font-mono text-ink-subtle">
            {steps.filter((s) => s.status === "PASSED").length} / 10 Steps Completed
          </span>
        </div>

        {/* Steps Timeline Grid */}
        <div className="space-y-3">
          {steps.map((step) => {
            const isPassed = step.status === "PASSED";
            const isFailed = step.status === "FAILED";
            const isRunning = step.status === "RUNNING";

            return (
              <div
                key={step.stepNumber}
                className={`rounded-lg border p-3.5 text-xs transition ${
                  isPassed
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : isFailed
                    ? "border-rose-500/30 bg-rose-500/5"
                    : isRunning
                    ? "border-brand/40 bg-brand/10"
                    : "border-line bg-surface/50 opacity-70"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                        isPassed
                          ? "bg-emerald-500/20 text-emerald-400"
                          : isFailed
                          ? "bg-rose-500/20 text-rose-400"
                          : isRunning
                          ? "bg-brand/20 text-brand"
                          : "bg-surface-overlay text-ink-subtle"
                      }`}
                    >
                      {step.stepNumber}
                    </span>

                    <div>
                      <h4 className="font-semibold text-ink">{step.name}</h4>
                      <p className="text-[11px] text-ink-subtle">{step.description}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {step.durationSeconds && (
                      <span className="flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
                        <Clock className="h-3 w-3" />
                        {step.durationSeconds}s
                      </span>
                    )}

                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        isPassed
                          ? "bg-emerald-500/20 text-emerald-400"
                          : isFailed
                          ? "bg-rose-500/20 text-rose-400"
                          : isRunning
                          ? "bg-brand/20 text-brand"
                          : "bg-surface-overlay text-ink-subtle"
                      }`}
                    >
                      {step.status}
                    </span>
                  </div>
                </div>

                {/* Step Logs */}
                {step.logs && step.logs.length > 0 && (
                  <div className="mt-2.5 rounded bg-[#0d1117] p-2.5 font-mono text-[11px] text-gray-300 space-y-1">
                    {step.logs.map((log, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <span className="text-gray-600 select-none">$</span>
                        <span className="whitespace-pre-wrap">{log}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wider text-ink-subtle">{label}</dt>
      <dd className={`mt-0.5 text-xs text-ink font-semibold ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}
