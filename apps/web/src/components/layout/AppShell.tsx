import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";

const titles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/projects": "Projects",
  "/analysis": "Repository Analysis",
  "/deployments": "Deployments",
  "/risk": "Risk Prediction",
  "/infrastructure": "Infrastructure Generator",
  "/monitoring": "Monitoring",
  "/incidents": "Incident Investigation",
  "/evaluations": "AI Evaluations",
  "/healing": "Self-Healing Events",
  "/copilot": "AI DevOps Copilot",
  "/settings": "Settings",
};

function resolveTitle(pathname: string): string {
  if (pathname.startsWith("/projects/")) return "Project Details";
  if (pathname.startsWith("/deployments/")) return "Deployment Details";
  return titles[pathname] ?? "AutoOps Intelligence";
}

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen bg-surface">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-brand focus:px-3 focus:py-2 focus:text-brand-foreground"
      >
        Skip to content
      </a>
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar title={resolveTitle(pathname)} onMenuClick={() => setSidebarOpen(true)} />
        <main id="main-content" className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
