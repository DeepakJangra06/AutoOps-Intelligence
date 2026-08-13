import { Link } from "react-router-dom";
import type { Deployment } from "@/types/domain";
import { DeploymentStatusBadge } from "@/components/ui/Badges";
import { RiskLevelBadge } from "@/components/ui/Badges";
import { EmptyState } from "@/components/states/EmptyState";
import { formatDateTime, formatDuration } from "@/lib/utils";

interface DeploymentTableProps {
  deployments: Deployment[];
  emptyMessage?: string;
}

export function DeploymentTable({
  deployments,
  emptyMessage = "No deployments yet.",
}: DeploymentTableProps) {
  if (deployments.length === 0) {
    return <EmptyState title="No deployments" description={emptyMessage} />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wider text-ink-subtle">
          <tr>
            <th scope="col" className="px-3 py-3 font-medium">
              Deployment
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Project
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Status
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Risk
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Started
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Duration
            </th>
          </tr>
        </thead>
        <tbody>
          {deployments.map((d) => (
            <tr key={d.id} className="border-b border-line/70 last:border-0 hover:bg-surface-overlay/60">
              <td className="px-3 py-3">
                <Link
                  to={`/deployments/${d.id}`}
                  className="font-medium text-brand hover:underline focus-visible:underline"
                >
                  {d.version}
                </Link>
                <p className="mt-0.5 max-w-xs truncate text-xs text-ink-muted">{d.message}</p>
              </td>
              <td className="px-3 py-3 text-ink-muted">{d.projectName}</td>
              <td className="px-3 py-3">
                <DeploymentStatusBadge status={d.status} />
              </td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className="tabular-nums text-ink">{d.riskScore}</span>
                  <RiskLevelBadge level={d.riskLevel} />
                </div>
              </td>
              <td className="px-3 py-3 text-ink-muted">{formatDateTime(d.startedAt)}</td>
              <td className="px-3 py-3 tabular-nums text-ink-muted">{formatDuration(d.durationSec)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
