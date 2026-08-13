import { Menu, Moon, Sun, LogOut, Bell } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

interface NavbarProps {
  title: string;
  onMenuClick: () => void;
}

export function Navbar({ title, onMenuClick }: NavbarProps) {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/80 px-4 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          className="rounded-lg p-2 text-ink-muted hover:bg-surface-overlay lg:hidden"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold text-ink sm:text-lg">{title}</p>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          className="rounded-lg p-2 text-ink-muted hover:bg-surface-overlay"
          aria-label="Notifications"
        >
          <Bell className="h-5 w-5" />
        </button>
        <button
          type="button"
          className="rounded-lg p-2 text-ink-muted hover:bg-surface-overlay"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        >
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        <div className="ml-1 hidden items-center gap-2 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 sm:flex">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md bg-brand/15 text-xs font-semibold text-brand"
            aria-hidden
          >
            {user?.name?.slice(0, 1) ?? "U"}
          </span>
          <div className="leading-tight">
            <p className="text-xs font-medium text-ink">{user?.name}</p>
            <p className="text-[11px] text-ink-subtle">{user?.role}</p>
          </div>
        </div>
        <button
          type="button"
          className="rounded-lg p-2 text-ink-muted hover:bg-surface-overlay"
          onClick={logout}
          aria-label="Sign out"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}
