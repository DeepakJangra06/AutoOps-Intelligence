import { NavLink } from "react-router-dom";
import {
  Activity,
  Boxes,
  FileCode2,
  Gauge,
  LayoutDashboard,
  FolderKanban,
  Settings,
  Shield,
  Rocket,
  X,
  BrainCircuit,
  FileSearch,
  Sparkles,
  Siren,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/analysis", label: "Repository Analysis", icon: FileSearch },
  { to: "/deployments", label: "Deployments", icon: Rocket },
  { to: "/risk", label: "Risk Prediction", icon: Gauge },
  { to: "/infrastructure", label: "Infrastructure", icon: FileCode2 },
  { to: "/monitoring", label: "Monitoring", icon: Activity },
  { to: "/incidents", label: "Incident Investigation", icon: Siren },
  { to: "/evaluations", label: "AI Evaluations", icon: BrainCircuit },
  { to: "/healing", label: "Self-Healing", icon: Shield },
  { to: "/copilot", label: "AI Copilot", icon: Sparkles },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm transition lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-line bg-surface-raised/95 backdrop-blur-md transition-transform lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Primary"
      >
        <div className="flex h-16 items-center justify-between border-b border-line px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-brand-foreground">
              <Boxes className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="font-display text-sm font-semibold leading-tight text-ink">AutoOps</p>
              <p className="text-[11px] uppercase tracking-[0.14em] text-ink-subtle">Intelligence</p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-ink-muted hover:bg-surface-overlay lg:hidden"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3">
          <ul className="space-y-1">
            {navItems.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                      isActive
                        ? "bg-brand/15 text-brand"
                        : "text-ink-muted hover:bg-surface-overlay hover:text-ink",
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-line p-4">
          <div className="flex items-center gap-2 rounded-lg bg-surface-overlay/80 px-3 py-2">
            <BrainCircuit className="h-4 w-4 text-brand" aria-hidden />
            <p className="text-xs text-ink-muted">Predictive · Self-healing DevOps</p>
          </div>
        </div>
      </aside>
    </>
  );
}
