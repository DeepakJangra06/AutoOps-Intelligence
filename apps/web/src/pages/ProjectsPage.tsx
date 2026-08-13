import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Project } from "@autoops/shared-types";
import { projectApi } from "@/lib/api";
import { EmptyState } from "@/components/states/EmptyState";
import { LoadingState } from "@/components/states/LoadingState";
import { ErrorState } from "@/components/states/ErrorState";
import { formatRelative } from "@/lib/utils";
import { ExternalLink, Plus, RefreshCw, X, AlertCircle } from "lucide-react";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [projectName, setProjectName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Re-analyzing state by project ID
  const [analyzingIds, setAnalyzingIds] = useState<Record<string, boolean>>({});

  const fetchProjects = async () => {
    try {
      setError(null);
      const data = await projectApi.list();
      setProjects(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load projects";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim()) return;

    setIsSubmitting(true);
    setModalError(null);

    try {
      const created = await projectApi.create({
        repositoryUrl: repoUrl.trim(),
        name: projectName.trim() || undefined,
      });

      // Optimistically insert and trigger initial analysis
      setProjects((prev) => [created, ...prev]);
      setIsModalOpen(false);
      setRepoUrl("");
      setProjectName("");

      // Trigger analysis immediately for created project
      handleRunAnalysis(created.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create project";
      setModalError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunAnalysis = async (projectId: string) => {
    setAnalyzingIds((prev) => ({ ...prev, [projectId]: true }));
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, analysisStatus: "ANALYZING" } : p)),
    );

    try {
      const result = await projectApi.analyze(projectId);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? result.project : p)));
    } catch (err: unknown) {
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, analysisStatus: "FAILED" } : p)),
      );
    } finally {
      setAnalyzingIds((prev) => ({ ...prev, [projectId]: false }));
    }
  };

  if (loading) {
    return <LoadingState label="Loading projects..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Failed to load projects"
        description={error}
        onRetry={fetchProjects}
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Projects</h1>
          <p className="page-subtitle">Linked GitHub repositories analyzed by AutoOps Intelligence.</p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setModalError(null);
            setIsModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add project
        </button>
      </header>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Connect a GitHub repository to begin automated architecture and security analysis."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const isAnalyzing = analyzingIds[project.id] || project.analysisStatus === "ANALYZING";
            const stack = [
              ...project.detectedLanguages,
              ...project.detectedFrameworks,
              ...project.detectedTechnologies,
            ];

            return (
              <article key={project.id} className="panel panel-dark-shadow flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/projects/${project.id}`}
                      className="font-display text-lg font-semibold text-ink hover:text-brand"
                    >
                      {project.name}
                    </Link>
                    <a
                      href={project.repositoryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 flex items-center gap-1 text-xs text-ink-subtle hover:text-brand"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden />
                      {project.owner}/{project.repositoryName}
                    </a>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${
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

                <div className="mt-4 flex flex-wrap gap-1.5 min-h-[2.5rem]">
                  {stack.length === 0 ? (
                    <span className="text-xs text-ink-subtle">
                      {project.analysisStatus === "PENDING"
                        ? "Pending analysis"
                        : "No technologies detected"}
                    </span>
                  ) : (
                    stack.map((item) => (
                      <span
                        key={item}
                        className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand"
                      >
                        {item}
                      </span>
                    ))
                  )}
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-ink-subtle">Owner</dt>
                    <dd className="mt-0.5 text-ink-muted">{project.owner}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-subtle">Created</dt>
                    <dd className="mt-0.5 text-ink-muted">{formatRelative(project.createdAt)}</dd>
                  </div>
                </dl>

                <div className="mt-auto pt-5 flex items-center gap-2">
                  <Link to={`/projects/${project.id}`} className="btn-secondary flex-1 text-center">
                    View details
                  </Link>
                  <button
                    type="button"
                    className="btn-secondary px-3"
                    title="Re-analyze Repository"
                    disabled={isAnalyzing}
                    onClick={() => handleRunAnalysis(project.id)}
                  >
                    <RefreshCw className={`h-4 w-4 ${isAnalyzing ? "animate-spin" : ""}`} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Project Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="panel panel-dark-shadow w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">Connect GitHub Repository</h2>
              <button
                type="button"
                className="text-ink-subtle hover:text-ink"
                onClick={() => setIsModalOpen(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1.5">
                  GitHub Repository URL <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="https://github.com/owner/repository"
                  className="input-field w-full"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                />
                <p className="mt-1 text-xs text-ink-subtle">
                  Supports public and private GitHub repositories.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted mb-1.5">
                  Project Display Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. AutoOps Core Web"
                  className="input-field w-full"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? "Connecting..." : "Add & Analyze"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
