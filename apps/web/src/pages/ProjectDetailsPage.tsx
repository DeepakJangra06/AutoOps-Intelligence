import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Project } from "@autoops/shared-types";
import { projectApi } from "@/lib/api";
import { getMockProject, MOCK_DEPLOYMENTS } from "@/data";
import { ErrorState } from "@/components/states/ErrorState";
import { LoadingState } from "@/components/states/LoadingState";
import { HealthBadge, RiskLevelBadge } from "@/components/ui/Badges";
import { DeploymentTable } from "@/components/ui/DeploymentTable";
import { RiskScoreCard } from "@/components/ui/RiskScoreCard";
import { HealthScoreCard } from "@/components/ui/HealthScoreCard";
import { formatDateTime } from "@/lib/utils";
import { ExternalLink, RefreshCw } from "lucide-react";

export function ProjectDetailsPage() {
  const { projectId = "" } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const fetchProjectDetails = async () => {
    try {
      setError(null);
      const data = await projectApi.getById(projectId);
      setProject(data);
    } catch (err: unknown) {
      // Fallback for mock project id if used in prototype tabs
      const mock = getMockProject(projectId);
      if (mock) {
        setProject({
          id: mock.id,
          name: mock.name,
          repositoryUrl: mock.repoUrl,
          owner: mock.id,
          repositoryName: mock.name.toLowerCase().replace(/\s+/g, "-"),
          detectedLanguages: ["TypeScript", "Node.js"],
          detectedFrameworks: mock.stack,
          detectedTechnologies: ["Docker", "PostgreSQL"],
          analysisStatus: "COMPLETED",
          createdBy: "mock-user",
          createdAt: mock.lastAnalyzedAt,
          updatedAt: mock.lastAnalyzedAt,
        });
      } else {
        const msg = err instanceof Error ? err.message : "Project not found";
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjectDetails();
  }, [projectId]);

  const handleRunAnalysis = async () => {
    if (!project) return;
    setIsAnalyzing(true);
    try {
      const res = await projectApi.analyze(project.id);
      setProject(res.project);
    } catch (err: unknown) {
      setProject((prev) => (prev ? { ...prev, analysisStatus: "FAILED" } : null));
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading project details..." />;
  }

  if (error || !project) {
    return (
      <ErrorState
        title="Project not found"
        description={error ?? "Could not locate project details."}
        onRetry={fetchProjectDetails}
      />
    );
  }

  const deployments = MOCK_DEPLOYMENTS.filter((d) => d.projectId === project.id);
  const stack = [
    ...project.detectedLanguages,
    ...project.detectedFrameworks,
    ...project.detectedTechnologies,
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-xs uppercase tracking-wider text-ink-subtle">Project</p>
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium capitalize ${
                project.analysisStatus === "COMPLETED"
                  ? "bg-emerald-500/10 text-emerald-400"
                  : project.analysisStatus === "FAILED"
                    ? "bg-rose-500/10 text-rose-400"
                    : "bg-amber-500/10 text-amber-400"
              }`}
            >
              {isAnalyzing ? "Analyzing..." : project.analysisStatus.toLowerCase()}
            </span>
          </div>
          <h1 className="page-title">{project.name}</h1>
          <a
            href={project.repositoryUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm text-ink-subtle hover:text-brand"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {project.repositoryUrl}
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary flex items-center gap-1.5"
            onClick={handleRunAnalysis}
            disabled={isAnalyzing}
          >
            <RefreshCw className={`h-4 w-4 ${isAnalyzing ? "animate-spin" : ""}`} />
            {isAnalyzing ? "Analyzing..." : "Re-analyze"}
          </button>
          <Link to={`/analysis?project=${project.id}`} className="btn-secondary">
            Analysis
          </Link>
          <Link to={`/risk?project=${project.id}`} className="btn-secondary">
            Risk
          </Link>
          <Link to={`/infrastructure?project=${project.id}`} className="btn-primary">
            Generate infra
          </Link>
        </div>
      </header>

      <section className="grid gap-4 lg:grid-cols-3">
        <RiskScoreCard score={15} level="low" />
        <HealthScoreCard score={92} subtitle="Status: Healthy" />
        <article className="panel panel-dark-shadow p-5">
          <h2 className="font-display text-sm font-semibold text-ink">Metadata & Stack</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Owner</dt>
              <dd className="font-mono text-xs">{project.owner}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Repository</dt>
              <dd className="font-mono text-xs">{project.repositoryName}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Health</dt>
              <dd>
                <HealthBadge status="healthy" />
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Risk level</dt>
              <dd>
                <RiskLevelBadge level="low" />
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Last analyzed</dt>
              <dd>{formatDateTime(project.updatedAt)}</dd>
            </div>
          </dl>

          <div className="mt-4 pt-3 border-t border-line/60">
            <dt className="text-xs text-ink-subtle mb-2">Detected Tech Stack</dt>
            <div className="flex flex-wrap gap-1.5">
              {stack.length === 0 ? (
                <span className="text-xs text-ink-subtle">No technologies detected yet.</span>
              ) : (
                stack.map((s) => (
                  <span
                    key={s}
                    className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand"
                  >
                    {s}
                  </span>
                ))
              )}
            </div>
          </div>
        </article>
      </section>

      <section className="panel panel-dark-shadow p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-semibold text-ink">Recent deployments</h2>
          <Link to="/deployments" className="text-sm font-medium text-brand hover:underline">
            View all
          </Link>
        </div>
        <DeploymentTable deployments={deployments} emptyMessage="No deployments for this project." />
      </section>
    </div>
  );
}
