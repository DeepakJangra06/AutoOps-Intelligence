import type {
  ApplicationHealthRecord,
  ProjectHealthSummary,
  PrometheusMetrics,
} from "@autoops/shared-types";
import { prisma } from "../config/prisma.js";
import { defaultHealthScoringSystem } from "./healthScoring.js";

export class MonitoringService {
  /**
   * Returns current health summary for a project including status badge and formula breakdown.
   */
  async getHealthSummary(projectId: string): Promise<ProjectHealthSummary> {
    let latestRecord = await this.getLatestRecord(projectId);

    if (!latestRecord) {
      // Generate initial telemetry snapshot if none exists
      latestRecord = await this.recordHealthSnapshot(projectId);
    }

    const breakdown = defaultHealthScoringSystem.calculateHealthScore({
      errorRate: latestRecord.errorRate,
      latency: latestRecord.latency,
      cpuUsage: latestRecord.cpuUsage,
      memoryUsage: latestRecord.memoryUsage,
      containerRestarts: latestRecord.containerRestarts,
    });

    return {
      projectId,
      currentHealth: latestRecord,
      status: breakdown.status,
      scoringFormula: breakdown.formula,
      weights: breakdown.weights,
      isMock: latestRecord.isMock,
    };
  }

  /**
   * Returns Prometheus-compatible metrics in JSON and standard Prometheus exposition text format.
   */
  async getMetrics(projectId: string): Promise<PrometheusMetrics> {
    let record = await this.getLatestRecord(projectId);
    if (!record) {
      record = await this.recordHealthSnapshot(projectId);
    }

    const cpuUsageRatio = Number((record.cpuUsage / 100.0).toFixed(4));
    const memoryUsagePercent = record.memoryUsage;
    const requestCountTotal = 14250 + Math.floor(Math.random() * 250);
    const responseLatencyMs = record.latency;
    const http4xxErrorsTotal = Math.floor(requestCountTotal * (record.errorRate * 0.007));
    const http5xxErrorsTotal = Math.floor(requestCountTotal * (record.errorRate * 0.003));
    const containerRestartsTotal = record.containerRestarts;
    const applicationHealthScore = record.healthScore;

    const rawPrometheusText = `
# HELP autoops_cpu_usage_ratio Current CPU usage ratio (0.0 to 1.0)
# TYPE autoops_cpu_usage_ratio gauge
autoops_cpu_usage_ratio{project_id="${projectId}",is_mock="${record.isMock}"} ${cpuUsageRatio}

# HELP autoops_memory_usage_percent Current Memory usage percentage (0 to 100)
# TYPE autoops_memory_usage_percent gauge
autoops_memory_usage_percent{project_id="${projectId}",is_mock="${record.isMock}"} ${memoryUsagePercent}

# HELP autoops_http_requests_total Total HTTP requests served
# TYPE autoops_http_requests_total counter
autoops_http_requests_total{project_id="${projectId}",is_mock="${record.isMock}"} ${requestCountTotal}

# HELP autoops_http_response_latency_milliseconds Average HTTP response latency
# TYPE autoops_http_response_latency_milliseconds gauge
autoops_http_response_latency_milliseconds{project_id="${projectId}",is_mock="${record.isMock}"} ${responseLatencyMs}

# HELP autoops_http_requests_4xx_total Total HTTP 4xx client error responses
# TYPE autoops_http_requests_4xx_total counter
autoops_http_requests_4xx_total{project_id="${projectId}",is_mock="${record.isMock}"} ${http4xxErrorsTotal}

# HELP autoops_http_requests_5xx_total Total HTTP 5xx server error responses
# TYPE autoops_http_requests_5xx_total counter
autoops_http_requests_5xx_total{project_id="${projectId}",is_mock="${record.isMock}"} ${http5xxErrorsTotal}

# HELP autoops_container_restarts_total Total container restarts
# TYPE autoops_container_restarts_total counter
autoops_container_restarts_total{project_id="${projectId}",is_mock="${record.isMock}"} ${containerRestartsTotal}

# HELP autoops_application_health_score Computed application health score (0 to 100)
# TYPE autoops_application_health_score gauge
autoops_application_health_score{project_id="${projectId}",is_mock="${record.isMock}"} ${applicationHealthScore}
`.trim();

    return {
      cpuUsageRatio,
      memoryUsagePercent,
      requestCountTotal,
      responseLatencyMs,
      http4xxErrorsTotal,
      http5xxErrorsTotal,
      containerRestartsTotal,
      applicationHealthScore,
      rawPrometheusText,
      isMock: record.isMock,
    };
  }

  /**
   * Retrieves historical time-series list of ApplicationHealth records for plotting frontend charts.
   */
  async getHealthHistory(projectId: string, limit: number = 20): Promise<ApplicationHealthRecord[]> {
    try {
      const records = await prisma.applicationHealth.findMany({
        where: { projectId },
        orderBy: { timestamp: "desc" },
        take: limit,
      });

      if (records.length === 0) {
        return this.generateMockHistorySeries(projectId, limit);
      }

      return records.reverse().map((r) => this.mapToRecord(r));
    } catch {
      // Fallback for test/offline DB environment
      return this.generateMockHistorySeries(projectId, limit);
    }
  }

  /**
   * Persists a new ApplicationHealth telemetry snapshot.
   */
  async recordHealthSnapshot(
    projectId: string,
    data?: Partial<{
      deploymentId: string;
      errorRate: number;
      latency: number;
      cpuUsage: number;
      memoryUsage: number;
      containerRestarts: number;
      isMock: boolean;
    }>,
  ): Promise<ApplicationHealthRecord> {
    const errorRate = data?.errorRate ?? Number((Math.random() * 2.5).toFixed(2));
    const latency = data?.latency ?? Math.floor(45 + Math.random() * 80);
    const cpuUsage = data?.cpuUsage ?? Number((25 + Math.random() * 35).toFixed(1));
    const memoryUsage = data?.memoryUsage ?? Number((40 + Math.random() * 30).toFixed(1));
    const containerRestarts = data?.containerRestarts ?? 0;
    const isMock = data?.isMock ?? true;

    const scoring = defaultHealthScoringSystem.calculateHealthScore({
      errorRate,
      latency,
      cpuUsage,
      memoryUsage,
      containerRestarts,
    });

    try {
      const created = await prisma.applicationHealth.create({
        data: {
          projectId,
          deploymentId: data?.deploymentId ?? null,
          healthScore: scoring.healthScore,
          errorRate,
          latency,
          cpuUsage,
          memoryUsage,
          containerRestarts,
          isMock,
        },
      });
      return this.mapToRecord(created);
    } catch {
      // Memory fallback if DB offline
      return {
        id: `health-${Date.now()}`,
        projectId,
        deploymentId: data?.deploymentId ?? null,
        healthScore: scoring.healthScore,
        errorRate,
        latency,
        cpuUsage,
        memoryUsage,
        containerRestarts,
        isMock,
        timestamp: new Date().toISOString(),
      };
    }
  }

  private async getLatestRecord(projectId: string): Promise<ApplicationHealthRecord | null> {
    try {
      const record = await prisma.applicationHealth.findFirst({
        where: { projectId },
        orderBy: { timestamp: "desc" },
      });
      return record ? this.mapToRecord(record) : null;
    } catch {
      return null;
    }
  }

  private generateMockHistorySeries(projectId: string, points: number = 15): ApplicationHealthRecord[] {
    const now = Date.now();
    const series: ApplicationHealthRecord[] = [];

    for (let i = points - 1; i >= 0; i--) {
      const ts = new Date(now - i * 60 * 1000).toISOString();
      const errorRate = Number((0.5 + Math.random() * 2.0).toFixed(2));
      const latency = Math.floor(50 + Math.random() * 70);
      const cpuUsage = Number((30 + Math.random() * 25).toFixed(1));
      const memoryUsage = Number((45 + Math.random() * 20).toFixed(1));
      const containerRestarts = i === 2 ? 1 : 0;

      const scoring = defaultHealthScoringSystem.calculateHealthScore({
        errorRate,
        latency,
        cpuUsage,
        memoryUsage,
        containerRestarts,
      });

      series.push({
        id: `mock-pt-${i}`,
        projectId,
        deploymentId: null,
        healthScore: scoring.healthScore,
        errorRate,
        latency,
        cpuUsage,
        memoryUsage,
        containerRestarts,
        isMock: true,
        timestamp: ts,
      });
    }

    return series;
  }

  private mapToRecord(dbRecord: {
    id: string;
    projectId: string;
    deploymentId: string | null;
    healthScore: number;
    errorRate: number;
    latency: number;
    cpuUsage: number;
    memoryUsage: number;
    containerRestarts: number;
    isMock: boolean;
    timestamp: Date;
  }): ApplicationHealthRecord {
    return {
      id: dbRecord.id,
      projectId: dbRecord.projectId,
      deploymentId: dbRecord.deploymentId,
      healthScore: dbRecord.healthScore,
      errorRate: dbRecord.errorRate,
      latency: dbRecord.latency,
      cpuUsage: dbRecord.cpuUsage,
      memoryUsage: dbRecord.memoryUsage,
      containerRestarts: dbRecord.containerRestarts,
      isMock: dbRecord.isMock,
      timestamp: dbRecord.timestamp.toISOString(),
    };
  }
}

export const monitoringService = new MonitoringService();
