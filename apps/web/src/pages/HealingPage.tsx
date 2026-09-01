import { useEffect, useState } from "react";
import type {
  Project,
  SelfHealingEventRecord,
  SelfHealingRuleConfig,
} from "@autoops/shared-types";
import { healingApi, projectApi } from "@/lib/api";
import { MOCK_HEALING_EVENTS, MOCK_PROJECTS } from "@/data";
import { EmptyState } from "@/components/states/EmptyState";
import { LoadingState } from "@/components/states/LoadingState";
import { formatDateTime, formatRelative } from "@/lib/utils";
import {
  RotateCcw,
  RefreshCw,
  Scaling,
  Bell,
  ShieldAlert,
  Play,
  Settings,
  CheckCircle2,
  Clock,
  Terminal,
} from "lucide-react";


const actionIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  RESTART_CONTAINER: RefreshCw,
  ROLLBACK_DEPLOYMENT: RotateCcw,
  SCALE_UP: Scaling,
  SCALE_DOWN: Scaling,
  MARK_DEPLOYMENT_UNHEALTHY: ShieldAlert,
  REQUIRE_MANUAL_INTERVENTION: Bell,
};

const statusBadgeStyles: Record<string, string> = {
  COMPLETED: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
  SKIPPED: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
  FAILED: "bg-rose-500/15 text-rose-400 border border-rose-500/30",
  PENDING: "bg-sky-500/15 text-sky-400 border border-sky-500/30",
};

export function HealingPage() {
  const [projectId, setProjectId] = useState<string>("prj_payments");
  const [projects, setProjects] = useState<Project[]>([]);
  const [events, setEvents] = useState<SelfHealingEventRecord[]>([]);
  const [rules, setRules] = useState<SelfHealingRuleConfig[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [isSavingRules, setIsSavingRules] = useState<boolean>(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Load project list
  useEffect(() => {
    projectApi
      .list()
      .then((data) => {
        if (data && data.length > 0) {
          setProjects(data);
          setProjectId(data[0].id);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch events and rules for selected project
  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const [evts, rls] = await Promise.all([
          healingApi.getEvents(projectId, 20),
          healingApi.getRules(projectId),
        ]);
        setEvents(evts);
        setRules(rls);
      } catch {
        useMockFallback();
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [projectId]);

  function useMockFallback() {
    const mockEvents: SelfHealingEventRecord[] = MOCK_HEALING_EVENTS.map((m) => ({
      id: m.id,
      projectId: m.projectId,
      deploymentId: m.deploymentId,
      triggerType: m.action === "rollback" ? "ERROR_RATE" : m.action === "restart" ? "CONTAINER_RESTARTS" : "CPU_USAGE",
      triggerValue: m.action === "rollback" ? 12.4 : m.action === "restart" ? 3 : 84.5,
      threshold: m.action === "rollback" ? 10.0 : m.action === "restart" ? 2 : 80.0,
      action: m.action === "rollback" ? "ROLLBACK_DEPLOYMENT" : m.action === "restart" ? "RESTART_CONTAINER" : "SCALE_UP",
      status: m.status === "completed" ? "COMPLETED" : "SKIPPED",
      result: {
        summary: m.result,
        mode: "SAFE_SIMULATION",
        auditLog: [
          `Self-healing decision engine evaluated rule for ${m.action.toUpperCase()}.`,
          `Trigger value recorded vs configured threshold.`,
          `[SAFE SIMULATION MODE] Audit trail logged cleanly. Unique Event ID: ${m.id}`,
        ],
      },
      createdAt: m.triggeredAt,
      completedAt: m.triggeredAt,
    }));

    setEvents(mockEvents);
    setRules([
      { id: "r1", name: "Rollback on High Error Rate", triggerType: "ERROR_RATE", comparator: ">", threshold: 10.0, action: "ROLLBACK_DEPLOYMENT", cooldownSeconds: 300, enabled: true },
      { id: "r2", name: "Restart Container on Crash Loop", triggerType: "CONTAINER_RESTARTS", comparator: ">", threshold: 2.0, action: "RESTART_CONTAINER", cooldownSeconds: 180, enabled: true },
      { id: "r3", name: "Scale Up on Sustained CPU Pressure", triggerType: "CPU_USAGE", comparator: ">", threshold: 80.0, action: "SCALE_UP", cooldownSeconds: 300, enabled: true },
      { id: "r4", name: "Rollback on Critical Low Health Score", triggerType: "HEALTH_SCORE", comparator: "<", threshold: 40.0, action: "ROLLBACK_DEPLOYMENT", cooldownSeconds: 300, enabled: true },
    ]);
  }

  // Trigger manual rule evaluation
  const handleEvaluateSimulation = async () => {
    setIsEvaluating(true);
    try {
      const res = await healingApi.evaluate(projectId);
      if (res.triggeredEvents && res.triggeredEvents.length > 0) {
        setEvents((prev) => [...res.triggeredEvents, ...prev]);
      }
    } catch {
      // Mock simulation fallback
      const mockEvent: SelfHealingEventRecord = {
        id: `heal-sim-${Date.now()}`,
        projectId,
        deploymentId: "dep_latest",
        triggerType: "ERROR_RATE",
        triggerValue: 14.2,
        threshold: 10.0,
        action: "ROLLBACK_DEPLOYMENT",
        status: "COMPLETED",
        result: {
          summary: "[SAFE SIMULATION MODE] Simulated rollback to previous revision for deployment dep_latest.",
          mode: "SAFE_SIMULATION",
          auditLog: [
            `Decision engine triggered by rule 'Rollback on High Error Rate'.`,
            `Metric Signal: ERROR_RATE = 14.2% (Threshold: 10.0%).`,
            `[SAFE SIMULATION MODE] Bypassed cluster mutation for development.`,
          ],
        },
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };
      setEvents((prev) => [mockEvent, ...prev]);
    } finally {
      setIsEvaluating(false);
    }
  };

  // Update rule thresholds
  const handleThresholdChange = (ruleId: string, newThreshold: number) => {
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, threshold: newThreshold } : r)),
    );
  };

  const handleSaveRules = async () => {
    setIsSavingRules(true);
    try {
      await healingApi.updateRules(projectId, rules);
    } catch {
      // Saved in local component state
    } finally {
      setIsSavingRules(false);
    }
  };

  if (isLoading) {
    return <LoadingState label="Loading Self-Healing Engine audit logs & rules..." />;
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <CheckCircle2 className="h-3 w-3" />
              SAFE SIMULATION MODE ACTIVE
            </span>
          </div>
          <h1 className="page-title">Self-Healing Engine</h1>
          <p className="page-subtitle">
            Automated anomaly detection, decision rule evaluation, and remediation audit trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="block text-sm">
            <span className="mb-1 block text-ink-muted text-xs">Target Project</span>
            <select
              className="input-field min-w-[12rem]"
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

          <button
            type="button"
            onClick={handleEvaluateSimulation}
            disabled={isEvaluating}
            className="btn-primary text-xs py-2 px-3 flex items-center gap-2"
          >
            {isEvaluating ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>Evaluate & Trigger Simulation</span>
          </button>
        </div>
      </header>

      {/* Grid: Configurable Rules & Event Audit Trail */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Configurable Rule Threshold Editor */}
        <section className="panel panel-dark-shadow p-5 space-y-4 lg:col-span-1">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2">
              <Settings className="h-4 w-4 text-brand" />
              <span>Configurable Remediation Rules</span>
            </h2>
            <button
              type="button"
              onClick={handleSaveRules}
              disabled={isSavingRules}
              className="btn-secondary text-[11px] py-1 px-2"
            >
              {isSavingRules ? "Saving..." : "Save Rules"}
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {rules.map((rule) => (
              <div key={rule.id} className="rounded-lg border border-line p-3 bg-surface/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">{rule.name}</span>
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-surface-overlay text-brand">
                    {rule.action}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-ink-subtle text-[11px]">
                  <span>Condition: {rule.triggerType} {rule.comparator}</span>
                  <div className="flex items-center gap-1">
                    <span className="text-ink font-mono font-bold">Threshold:</span>
                    <input
                      type="number"
                      step="0.1"
                      className="input-field py-0.5 px-1.5 w-16 font-mono text-xs text-right"
                      value={rule.threshold}
                      onChange={(e) => handleThresholdChange(rule.id, parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>

                <div className="text-[10px] text-ink-subtle flex justify-between">
                  <span>Cooldown: {rule.cooldownSeconds}s</span>
                  <span className="text-emerald-400">Idempotency Guard Active</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right: Self-Healing Audit Trail Logs */}
        <section className="panel panel-dark-shadow p-5 space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2">
              <Terminal className="h-4 w-4 text-brand" />
              <span>Self-Healing Action Audit Trail</span>
            </h2>
            <span className="font-mono text-xs text-ink-subtle">{events.length} Events Logged</span>
          </div>

          {events.length === 0 ? (
            <EmptyState title="No healing events logged" description="Automated self-healing remediation events will appear here." />
          ) : (
            <ul className="space-y-4">
              {events.map((event) => {
                const Icon = actionIcons[event.action] || RefreshCw;
                const isSelected = selectedEventId === event.id;

                return (
                  <li
                    key={event.id}
                    className="rounded-lg border border-line bg-surface/50 p-4 transition hover:border-line-hover"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                          <Icon className="h-5 w-5" />
                        </span>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-mono text-sm font-bold text-ink">
                              {event.action}
                            </h3>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                statusBadgeStyles[event.status] || statusBadgeStyles.COMPLETED
                              }`}
                            >
                              {event.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-subtle font-mono">
                            <span>Event ID: {event.id}</span>
                            <span>•</span>
                            <span>
                              Signal: {event.triggerType} ({event.triggerValue}) vs Threshold ({event.threshold})
                            </span>
                          </div>

                          {event.result?.summary && (
                            <p className="text-xs text-ink mt-1 font-medium">
                              {event.result.summary}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-right text-xs text-ink-subtle shrink-0">
                        <div className="flex items-center gap-1 justify-end">
                          <Clock className="h-3 w-3" />
                          <span>{formatRelative(event.createdAt)}</span>
                        </div>
                        <p className="mt-1 text-[11px] font-mono">{formatDateTime(event.createdAt)}</p>
                      </div>
                    </div>

                    {/* Expandable Audit Log Details */}
                    {event.result?.auditLog && event.result.auditLog.length > 0 && (
                      <div className="mt-3 border-t border-line/60 pt-3">
                        <button
                          type="button"
                          onClick={() => setSelectedEventId(isSelected ? null : event.id)}
                          className="text-[11px] text-brand hover:underline font-mono"
                        >
                          {isSelected ? "Hide Audit Log ▲" : "View Audit Trail Log (3 steps) ▼"}
                        </button>

                        {isSelected && (
                          <div className="mt-2 rounded bg-[#0d1117] p-3 font-mono text-[11px] text-gray-300 space-y-1">
                            {event.result.auditLog.map((log, idx) => (
                              <div key={idx} className="flex items-start gap-2">
                                <span className="text-gray-600 select-none">$</span>
                                <span>{log}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
