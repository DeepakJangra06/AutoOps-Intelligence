import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute, PublicOnlyRoute } from "@/components/layout/RouteGuards";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import { DashboardPage } from "@/pages/DashboardPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { ProjectDetailsPage } from "@/pages/ProjectDetailsPage";
import { AnalysisPage } from "@/pages/AnalysisPage";
import { DeploymentsPage } from "@/pages/DeploymentsPage";
import { DeploymentDetailsPage } from "@/pages/DeploymentDetailsPage";
import { RiskPage } from "@/pages/RiskPage";
import { InfrastructurePage } from "@/pages/InfrastructurePage";
import { MonitoringPage } from "@/pages/MonitoringPage";
import { HealingPage } from "@/pages/HealingPage";
import { CopilotPage } from "@/pages/CopilotPage";
import { IncidentsPage } from "@/pages/IncidentsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { EvaluationsPage } from "@/pages/EvaluationsPage";

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:projectId" element={<ProjectDetailsPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/deployments" element={<DeploymentsPage />} />
          <Route path="/deployments/:deploymentId" element={<DeploymentDetailsPage />} />
          <Route path="/risk" element={<RiskPage />} />
          <Route path="/infrastructure" element={<InfrastructurePage />} />
          <Route path="/monitoring" element={<MonitoringPage />} />
          <Route path="/healing" element={<HealingPage />} />
          <Route path="/copilot" element={<CopilotPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/evaluations" element={<EvaluationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
