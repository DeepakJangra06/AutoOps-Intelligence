/**
 * Data access boundary.
 *
 * Today: re-exports mock data.
 * Later: swap implementations to call `VITE_API_BASE_URL` without rewriting pages.
 */
export {
  MOCK_CURRENT_USER,
  MOCK_DASHBOARD,
  MOCK_DEPLOYMENTS,
  MOCK_HEALING_EVENTS,
  MOCK_INFRA,
  MOCK_MONITORING,
  MOCK_PROJECTS,
  MOCK_SETTINGS,
  getMockAnalysis,
  getMockDeployment,
  getMockProject,
  getMockRisk,
} from "@/data/mock";
