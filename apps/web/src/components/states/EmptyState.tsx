import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex min-h-[10rem] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-surface-overlay/40 p-8 text-center",
        className,
      )}
    >
      <Icon className="h-8 w-8 text-ink-subtle" aria-hidden />
      <div>
        <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
        {description ? <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
