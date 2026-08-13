import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Project, ProjectAnalysisDetails, StructuredAnalysisResult } from "@autoops/shared-types";
import { projectApi } from "@/lib/api";
import { MOCK_PROJECTS, getMockAnalysis } from "@/data";
import { LoadingState } from "@/components/states/LoadingState";
import { EmptyState } from "@/components/states/EmptyState";
import { formatDateTime } from "@/lib/utils";
import { ExternalLink, RefreshCw, FileCode, Server, Layers, Database, Cpu, Terminal, CheckCircle2, XCircle } from "lucide-react";

export function AnalysisPage() {
  const [params, setParams] = useSearchParams();
  const initialParam = params.get("project") ?? "";

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialParam);
  const [analysisDetails, setAnalysisDetails] = useState<ProjectAnalysisDetails | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch real projects list
  useEffect(() => {
    async function loadProjects() {
      try {
        const realProjects = await projectApi.list();
        setProjects(realProjects);

        if (!selectedProjectId && realProjects.length > 0) {
          setSelectedProjectId(realProjects[0].id);
        }
      } catch (err) {
        // Fallback to mock projects if API fails or empty
      } finally {
        setLoadingProjects(false);
      }
    }
    loadProjects();
  }, []);

  // Fetch or trigger analysis when selectedProjectId changes
  useEffect(() => {
    if (!selectedProjectId) return;

    async function runOrFetchAnalysis() {
      setAnalyzing(true);
      setError(null);

      try {
        const details = await projectApi.analyze(selectedProjectId);
        setAnalysisDetails(details);
      } catch (err: unknown) {
        // Check if mock project
        const mockObj = MOCK_PROJECTS.find((p) => p.id === selectedProjectId);
        if (mockObj) {
          const mockAnalysis = getMockAnalysis(mockObj.id);
          const mockStructured: StructuredAnalysisResult = {
            projectType: "full-stack",
            languages: mockAnalysis.languages.map((l) => l.name),
            frontend: { framework: mockAnalysis.frameworks[0] ?? "React", language: "TypeScript" },
            backend: { framework: "Node.js (Express)", language: "TypeScript" },
            database: { detected: true, technology: "PostgreSQL", indicators: ["Prisma ORM"] },
            packageManagers: ["npm"],
            buildTools: ["Vite", "tsc"],
            devops: { docker: true, kubernetes: false, ciCd: true, terraform: false },
          };

          setAnalysisDetails({
            project: {
              id: mockObj.id,
              name: mockObj.name,
              repositoryUrl: mockObj.repoUrl,
              owner: "mock-owner",
              repositoryName: mockObj.name.toLowerCase().replace(/\s+/g, "-"),
              detectedLanguages: mockAnalysis.languages.map((l) => l.name),
              detectedFrameworks: mockAnalysis.frameworks,
              detectedTechnologies: ["Docker", "Kubernetes"],
              structuredAnalysis: mockStructured,
              analysisStatus: "COMPLETED",
              createdBy: "mock-user",
              createdAt: mockAnalysis.analyzedAt,
              updatedAt: mockAnalysis.analyzedAt,
            },
            detectedFiles: mockAnalysis.structure.map((s) => ({
              path: s.path,
              category: "infrastructure",
              type: s.type,
            })),
            treeCount: mockAnalysis.structure.length,
          });
        } else {
          const msg = err instanceof Error ? err.message : "Failed to analyze repository";
          setError(msg);
        }
      } finally {
        setAnalyzing(false);
      }
    }

    runOrFetchAnalysis();
  }, [selectedProjectId]);

  const handleProjectSelect = (id: string) => {
    setSelectedProjectId(id);
    setParams({ project: id });
  };

  const handleTriggerReanalyze = async () => {
    if (!selectedProjectId) return;
    setAnalyzing(true);
    setError(null);
    try {
      const details = await projectApi.analyze(selectedProjectId);
      setAnalysisDetails(details);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Analysis failed";
      setError(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  if (loadingProjects) {
    return <LoadingState label="Loading repository analysis..." />;
  }

  const allProjects = [
    ...projects,
    // Add mock projects if not present in real list for smooth UI previewing
    ...MOCK_PROJECTS.filter((mp) => !projects.some((p) => p.id === mp.id)).map((mp) => ({
      id: mp.id,
      name: mp.name,
      repositoryUrl: mp.repoUrl,
      owner: "demo",
      repositoryName: mp.name.toLowerCase(),
      detectedLanguages: ["TypeScript"],
      detectedFrameworks: mp.stack,
      detectedTechnologies: ["Docker"],
      analysisStatus: "COMPLETED" as const,
      createdBy: "demo",
      createdAt: mp.lastAnalyzedAt,
      updatedAt: mp.lastAnalyzedAt,
    })),
  ];

  const currentProject = analysisDetails?.project;
  const profile: StructuredAnalysisResult | undefined =
    currentProject?.structuredAnalysis ?? (analysisDetails as unknown as { structuredAnalysis?: StructuredAnalysisResult })?.structuredAnalysis;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Project Intelligence Engine</h1>
          <p className="page-subtitle">Modular technology profiling, framework detection, and DevOps indicators.</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="block text-sm">
            <span className="sr-only">Select Project</span>
            <select
              className="input-field min-w-[14rem]"
              value={selectedProjectId}
              onChange={(e) => handleProjectSelect(e.target.value)}
            >
              <option value="" disabled>
                Select a project...
              </option>
              {allProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-secondary flex items-center gap-1.5"
            onClick={handleTriggerReanalyze}
            disabled={analyzing || !selectedProjectId}
            title="Re-run analysis"
          >
            <RefreshCw className={`h-4 w-4 ${analyzing ? "animate-spin" : ""}`} />
            {analyzing ? "Analyzing..." : "Re-analyze"}
          </button>
        </div>
      </header>

      {analyzing && !analysisDetails ? (
        <LoadingState label="Analyzing repository profile with Project Intelligence Engine..." />
      ) : error ? (
        <EmptyState title="Analysis Failed" description={error} />
      ) : !currentProject || !analysisDetails ? (
        <EmptyState
          title="No Project Selected"
          description="Select or add a GitHub repository project to run live analysis."
        />
      ) : (
        <>
          {/* Main Structured Technology Profile Grid */}
          <section className="grid gap-4 lg:grid-cols-3">
            <article className="panel panel-dark-shadow p-5 lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="rounded bg-brand/15 px-2 py-0.5 text-xs font-semibold text-brand uppercase tracking-wider">
                      {profile?.projectType ?? "project"}
                    </span>
                    <span className="text-xs text-ink-subtle">Classification</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    {currentProject.name}
                  </h2>
                  <a
                    href={currentProject.repositoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 flex items-center gap-1 text-xs text-brand hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {currentProject.repositoryUrl}
                  </a>
                </div>
                <time className="text-xs text-ink-subtle">
                  Analyzed {formatDateTime(currentProject.updatedAt)}
                </time>
              </div>

              {/* Technology Profile Cards */}
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Frontend Profile */}
                <div className="rounded-lg bg-surface-overlay/50 p-4 border border-line/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    <Layers className="h-4 w-4 text-brand" /> Frontend Profile
                  </div>
                  <dl className="text-xs space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Framework</dt>
                      <dd className="font-semibold text-ink">{profile?.frontend.framework ?? "None / Static"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Language</dt>
                      <dd className="font-semibold text-ink">{profile?.frontend.language ?? "N/A"}</dd>
                    </div>
                  </dl>
                </div>

                {/* Backend Profile */}
                <div className="rounded-lg bg-surface-overlay/50 p-4 border border-line/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    <Server className="h-4 w-4 text-purple-400" /> Backend Profile
                  </div>
                  <dl className="text-xs space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Framework</dt>
                      <dd className="font-semibold text-ink">{profile?.backend.framework ?? "None / Unspecified"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Language</dt>
                      <dd className="font-semibold text-ink">{profile?.backend.language ?? "N/A"}</dd>
                    </div>
                  </dl>
                </div>

                {/* Database Indicators */}
                <div className="rounded-lg bg-surface-overlay/50 p-4 border border-line/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    <Database className="h-4 w-4 text-emerald-400" /> Database Indicators
                  </div>
                  <dl className="text-xs space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Detected</dt>
                      <dd className="font-semibold text-ink">
                        {profile?.database.detected ? (
                          <span className="text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Yes
                          </span>
                        ) : (
                          <span className="text-ink-subtle flex items-center gap-1">
                            <XCircle className="h-3.5 w-3.5" /> No
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Technology</dt>
                      <dd className="font-semibold text-ink">{profile?.database.technology ?? "None"}</dd>
                    </div>
                  </dl>
                </div>

                {/* Build Tools & Package Managers */}
                <div className="rounded-lg bg-surface-overlay/50 p-4 border border-line/40 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    <Cpu className="h-4 w-4 text-amber-400" /> Build & Tooling
                  </div>
                  <dl className="text-xs space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Package Managers</dt>
                      <dd className="font-semibold text-ink">
                        {profile?.packageManagers.length ? profile.packageManagers.join(", ") : "None"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink-subtle">Build Tools</dt>
                      <dd className="font-semibold text-ink">
                        {profile?.buildTools.length ? profile.buildTools.join(", ") : "None"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* DevOps Configuration Indicators */}
              <div>
                <h3 className="text-xs font-medium uppercase tracking-wider text-ink-subtle mb-3 flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-brand" /> DevOps & Infrastructure Configuration
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-overlay/60 border border-line/40">
                    <span className="text-ink-subtle">Docker</span>
                    {profile?.devops.docker ? (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Detected
                      </span>
                    ) : (
                      <span className="text-ink-subtle">No</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-overlay/60 border border-line/40">
                    <span className="text-ink-subtle">Kubernetes</span>
                    {profile?.devops.kubernetes ? (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Detected
                      </span>
                    ) : (
                      <span className="text-ink-subtle">No</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-overlay/60 border border-line/40">
                    <span className="text-ink-subtle">CI/CD</span>
                    {profile?.devops.ciCd ? (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Detected
                      </span>
                    ) : (
                      <span className="text-ink-subtle">No</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-surface-overlay/60 border border-line/40">
                    <span className="text-ink-subtle">Terraform (IaC)</span>
                    {profile?.devops.terraform ? (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Detected
                      </span>
                    ) : (
                      <span className="text-ink-subtle">No</span>
                    )}
                  </div>
                </div>
              </div>
            </article>

            {/* Structured JSON Output View */}
            <article className="panel panel-dark-shadow p-5 flex flex-col">
              <h2 className="font-display text-sm font-semibold text-ink mb-3 flex items-center gap-1.5">
                <FileCode className="h-4 w-4 text-brand" /> Structured Analysis Result
              </h2>
              <p className="text-xs text-ink-subtle mb-3">
                Engine output JSON profile stored in PostgreSQL database:
              </p>
              <pre className="flex-1 overflow-auto rounded-lg bg-surface-base p-3 font-mono text-[11px] leading-relaxed text-brand-light border border-line/60">
                {profile ? JSON.stringify(profile, null, 2) : "// No analysis output"}
              </pre>
            </article>
          </section>

          {/* Detected Files breakdown */}
          <section className="panel panel-dark-shadow p-5">
            <h2 className="mb-4 font-display text-sm font-semibold text-ink">
              Detected Configuration & Architecture Files
            </h2>
            {analysisDetails.detectedFiles.length === 0 ? (
              <p className="text-xs text-ink-subtle">No key configuration files matched.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {analysisDetails.detectedFiles.map((file) => (
                  <div
                    key={file.path}
                    className="flex items-center justify-between gap-3 rounded-lg bg-surface-overlay/60 p-3 border border-line/40"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs text-ink font-medium">{file.path}</p>
                      <p className="text-[11px] text-ink-subtle capitalize mt-0.5">{file.type}</p>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        file.category === "frontend"
                          ? "bg-blue-500/10 text-blue-400"
                          : file.category === "backend"
                            ? "bg-purple-500/10 text-purple-400"
                            : file.category === "workflow"
                              ? "bg-amber-500/10 text-amber-400"
                              : "bg-emerald-500/10 text-emerald-400"
                      }`}
                    >
                      {file.category}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
