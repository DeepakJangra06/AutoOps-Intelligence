import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DeploymentChartPoint, TimeSeriesPoint } from "@/types/domain";
import { useTheme } from "@/context/ThemeContext";

function useChartColors() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  return {
    grid: isDark ? "rgba(45,58,74,0.9)" : "rgba(203,213,225,0.9)",
    axis: isDark ? "#94a3b8" : "#64748b",
    tooltipBg: isDark ? "#0f1720" : "#ffffff",
    tooltipBorder: isDark ? "#2d3a4a" : "#cbd5e1",
    success: isDark ? "#34d399" : "#059669",
    danger: isDark ? "#f87171" : "#dc2626",
    brand: isDark ? "#2dd4bf" : "#0d9488",
  };
}

function ChartFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="panel panel-dark-shadow p-4 sm:p-5">
      <h2 className="mb-4 font-display text-sm font-semibold text-ink">{title}</h2>
      <div className="h-64 w-full">{children}</div>
    </section>
  );
}

export function DeploymentSuccessChart({ data }: { data: DeploymentChartPoint[] }) {
  const colors = useChartColors();
  return (
    <ChartFrame title="Deployment success vs failure">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} />
          <YAxis stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              background: colors.tooltipBg,
              border: `1px solid ${colors.tooltipBorder}`,
              borderRadius: 8,
            }}
          />
          <Legend />
          <Bar dataKey="success" name="Success" fill={colors.success} radius={[4, 4, 0, 0]} />
          <Bar dataKey="failed" name="Failed" fill={colors.danger} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function RiskTrendChart({ data }: { data: TimeSeriesPoint[] }) {
  const colors = useChartColors();
  return (
    <ChartFrame title="Risk score trend">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="riskFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colors.brand} stopOpacity={0.35} />
              <stop offset="100%" stopColor={colors.brand} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} />
          <YAxis stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} domain={[0, 100]} />
          <Tooltip
            contentStyle={{
              background: colors.tooltipBg,
              border: `1px solid ${colors.tooltipBorder}`,
              borderRadius: 8,
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            name="Risk"
            stroke={colors.brand}
            fill="url(#riskFill)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function SimpleLineChart({
  title,
  data,
  dataKey = "value",
}: {
  title: string;
  data: Record<string, string | number>[];
  dataKey?: string;
}) {
  const colors = useChartColors();
  return (
    <ChartFrame title={title}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} />
          <YAxis stroke={colors.axis} tick={{ fontSize: 12 }} tickLine={false} />
          <Tooltip
            contentStyle={{
              background: colors.tooltipBg,
              border: `1px solid ${colors.tooltipBorder}`,
              borderRadius: 8,
            }}
          />
          <Line type="monotone" dataKey={dataKey} stroke={colors.brand} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
