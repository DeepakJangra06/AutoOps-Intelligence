import { MOCK_HEALING_EVENTS } from "@/data";
import { EmptyState } from "@/components/states/EmptyState";
import { formatDateTime, formatRelative } from "@/lib/utils";
import { RotateCcw, RefreshCw, Scaling, Bell } from "lucide-react";

const actionIcon = {
  rollback: RotateCcw,
  restart: RefreshCw,
  scale: Scaling,
  notify: Bell,
} as const;

const statusClass = {
  completed: "text-success",
  failed: "text-danger",
  in_progress: "text-warning",
} as const;

export function HealingPage() {
  const events = MOCK_HEALING_EVENTS;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">Self-healing events</h1>
        <p className="page-subtitle">Automated remediation actions with audit trail (mock).</p>
      </header>

      {events.length === 0 ? (
        <EmptyState title="No healing events" description="Automated actions will appear here." />
      ) : (
        <ul className="space-y-3">
          {events.map((event) => {
            const Icon = actionIcon[event.action];
            return (
              <li key={event.id} className="panel panel-dark-shadow p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-semibold capitalize text-ink">
                          {event.action}
                        </h2>
                        <span className={`text-xs font-medium uppercase ${statusClass[event.status]}`}>
                          {event.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">{event.reason}</p>
                      <p className="mt-2 text-sm text-ink">{event.result}</p>
                      <p className="mt-2 font-mono text-xs text-ink-subtle">
                        {event.projectName} · {event.deploymentId}
                      </p>
                    </div>
                  </div>
                  <div className="text-right text-xs text-ink-subtle sm:min-w-[9rem]">
                    <time dateTime={event.triggeredAt}>{formatRelative(event.triggeredAt)}</time>
                    <p className="mt-1">{formatDateTime(event.triggeredAt)}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
