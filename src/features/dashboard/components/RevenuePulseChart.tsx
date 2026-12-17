import { useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/app/themeContext";
import { Panel, PanelContent, PanelHeader, PanelTitle } from "@/components/ui/card";
import {
  formatCompactInrFromPaise,
  formatInrFromPaise,
  paiseToWholeRupees,
} from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { RevenueSeriesPoint, TimeframeKey } from "../data/demoDashboardData";

interface RevenuePulseChartProps {
  timeframe: TimeframeKey;
  series: RevenueSeriesPoint[];
}

interface SeriesVisibility {
  collected: boolean;
  expected: boolean;
  overdue: boolean;
}

interface ChartDatum {
  label: string;
  collectedRupees: number;
  expectedRupees: number;
  overdueRupees: number;
  collectedPaise: number;
  expectedPaise: number;
  overduePaise: number;
}

export function RevenuePulseChart({
  timeframe,
  series,
}: RevenuePulseChartProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [visible, setVisible] = useState<SeriesVisibility>({
    collected: true,
    expected: true,
    overdue: true,
  });

  const data: ChartDatum[] = series.map((point) => ({
    label: point.label,
    collectedRupees: paiseToWholeRupees(point.collectedPaise),
    expectedRupees: paiseToWholeRupees(point.expectedPaise),
    overdueRupees: paiseToWholeRupees(point.overduePaise),
    collectedPaise: point.collectedPaise,
    expectedPaise: point.expectedPaise,
    overduePaise: point.overduePaise,
  }));

  const collectedStroke = isDark ? "#C6FF38" : "#3B5300";
  const expectedStroke = isDark ? "#8C968D" : "#576058";
  const overdueFill = isDark ? "#EF4444" : "#B91C1C";
  const gridColor = isDark
    ? "rgba(244, 246, 241, 0.06)"
    : "rgba(16, 19, 17, 0.07)";
  const tickColor = isDark ? "#8C968D" : "#576058";

  const toggleSeries = (key: keyof SeriesVisibility) => {
    setVisible((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.collected && !next.expected && !next.overdue) {
        return prev;
      }
      return next;
    });
  };

  return (
    <Panel className="flex h-full flex-col">
      <PanelHeader className="flex-col gap-3 sm:flex-row sm:items-center">
        <div>
          <PanelTitle>Revenue overview</PanelTitle>
          <p className="mt-0.5 text-xs text-ink-muted">
            Collected vs expected renewals and overdue amounts ({timeframe})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={visible.collected}
            onClick={() => toggleSeries("collected")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
              visible.collected
                ? "bg-accent/16 text-ink"
                : "bg-surface-elevated text-ink-muted opacity-60"
            )}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: collectedStroke }}
            />
            Collected
          </button>

          <button
            type="button"
            aria-pressed={visible.expected}
            onClick={() => toggleSeries("expected")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
              visible.expected
                ? "bg-surface-elevated text-ink"
                : "bg-surface-elevated text-ink-muted opacity-60"
            )}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: expectedStroke }}
            />
            Expected
          </button>

          <button
            type="button"
            aria-pressed={visible.overdue}
            onClick={() => toggleSeries("overdue")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
              visible.overdue
                ? "bg-status-error/12 text-ink"
                : "bg-surface-elevated text-ink-muted opacity-60"
            )}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: overdueFill }}
            />
            Overdue
          </button>
        </div>
      </PanelHeader>

      <PanelContent className="flex-1">
        <div className="h-[240px] w-full sm:h-[290px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 10, right: 8, left: -8, bottom: 0 }}
            >
              <defs>
                <linearGradient id="pulseCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={collectedStroke}
                    stopOpacity={isDark ? 0.24 : 0.18}
                  />
                  <stop
                    offset="100%"
                    stopColor={collectedStroke}
                    stopOpacity={0.01}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke={gridColor}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(val: number) =>
                  formatCompactInrFromPaise(Math.round(val) * 100)
                }
              />
              <Tooltip
                cursor={{ stroke: gridColor, strokeWidth: 1 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as ChartDatum | undefined;
                  if (!row) return null;
                  return (
                    <div className="rounded-lg border border-hairline-strong bg-surface p-3 shadow-xl">
                      <p className="font-display text-xs font-semibold text-ink">
                        {label}
                      </p>
                      <div className="mt-2 space-y-1 text-xs tabular-nums">
                        {visible.collected && (
                          <div className="flex items-center justify-between gap-5">
                            <span className="text-ink-muted">Collected</span>
                            <span className="font-semibold text-accent-text">
                              {formatInrFromPaise(row.collectedPaise)}
                            </span>
                          </div>
                        )}
                        {visible.expected && (
                          <div className="flex items-center justify-between gap-5">
                            <span className="text-ink-muted">Expected</span>
                            <span className="font-medium text-ink">
                              {formatInrFromPaise(row.expectedPaise)}
                            </span>
                          </div>
                        )}
                        {visible.overdue && (
                          <div className="flex items-center justify-between gap-5">
                            <span className="text-ink-muted">Overdue</span>
                            <span className="font-semibold text-status-error">
                              {formatInrFromPaise(row.overduePaise)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />

              {visible.overdue && (
                <Bar
                  dataKey="overdueRupees"
                  barSize={16}
                  radius={[3, 3, 0, 0]}
                  fill={overdueFill}
                  fillOpacity={0.75}
                />
              )}

              {visible.expected && (
                <Line
                  type="monotone"
                  dataKey="expectedRupees"
                  stroke={expectedStroke}
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              )}

              {visible.collected && (
                <Area
                  type="monotone"
                  dataKey="collectedRupees"
                  stroke={collectedStroke}
                  strokeWidth={2.5}
                  fill="url(#pulseCollectedGrad)"
                  activeDot={{ r: 5, strokeWidth: 0, fill: collectedStroke }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </PanelContent>
    </Panel>
  );
}
