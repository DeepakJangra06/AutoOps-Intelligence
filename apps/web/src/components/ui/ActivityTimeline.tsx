import type { ActivityItem } from "@/types/domain";
import { formatRelative } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  Boxes,
  FileSearch,
  Rocket,
  Shield,
} from "lucide-react";
import { EmptyState } from "@/components/states/EmptyState";

const iconMap = {
  deployment: Rocket,
  analysis: FileSearch,
  healing: Shield,
  risk: AlertTriangle,
  infra: Boxes,
};

interface ActivityTimelineProps {
  items: ActivityItem[];
}

export function ActivityTimeline({ items }: ActivityTimelineProps) {
  if (items.length === 0) {
    return <EmptyState title="No recent activity" description="Events will appear as the platform operates." />;
  }

  return (
    <ol className="space-y-4" aria-label="Recent activity">
      {items.map((item, index) => {
        const Icon = iconMap[item.type] ?? Activity;
        return (
          <li key={item.id} className="relative flex gap-3">
            {index < items.length - 1 ? (
              <span
                className="absolute left-[15px] top-9 h-[calc(100%-12px)] w-px bg-line"
                aria-hidden
              />
            ) : null}
            <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium text-ink">{item.title}</p>
                <time className="text-xs text-ink-subtle" dateTime={item.timestamp}>
                  {formatRelative(item.timestamp)}
                </time>
              </div>
              <p className="mt-0.5 text-sm text-ink-muted">{item.description}</p>
              {item.projectName ? (
                <p className="mt-1 font-mono text-xs text-ink-subtle">{item.projectName}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
