import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  ShieldAlert,
  Users,
} from "lucide-react";
import { Panel } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { TimeframeKey } from "../data/demoDashboardData";
import { AnimatedCounter } from "./AnimatedCounter";
import { CollectionRingVisual } from "./CollectionRingVisual";

interface EditorialHeaderProps {
  gymName: string;
  locationLabel: string;
  cycleLabel: string;
  timeframe: TimeframeKey;
  onTimeframeChange: (next: TimeframeKey) => void;
  collectedPaise: number;
  expectedPaise: number;
  overduePaise: number;
  partialBalancePaise: number;
  collectionDeltaPct: string;
  totalMembers: number;
  unverifiedCount: number;
  overdueCount: number;
}

const TIMEFRAMES: readonly TimeframeKey[] = ["30D", "90D", "6M"];

export function EditorialHeader({
  gymName,
  locationLabel,
  cycleLabel,
  timeframe,
  onTimeframeChange,
  collectedPaise,
  expectedPaise,
  overduePaise,
  partialBalancePaise,
  collectionDeltaPct,
  totalMembers,
  unverifiedCount,
  overdueCount,
}: EditorialHeaderProps) {
  const collectionPct =
    expectedPaise > 0 ? Math.round((collectedPaise / expectedPaise) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Compact Editorial Welcome */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            {locationLabel} · {cycleLabel}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {gymName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
          <CollectionRingVisual
            collectionPct={collectionPct}
            timeframeLabel={timeframe}
          />

          <div
            role="group"
            aria-label="Date range"
            className="inline-flex rounded-lg border border-hairline bg-surface p-1"
          >
            {TIMEFRAMES.map((item) => {
              const active = timeframe === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTimeframeChange(item)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "bg-accent text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Business Overview Strip */}
      <Panel elevated className="p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
          {/* Primary Collected Revenue */}
          <div className="lg:col-span-5">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
              <span>Collected revenue</span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-status-success/12 px-2 py-0.5 text-[11px] font-semibold text-status-success tabular-nums">
                <ArrowUpRight className="h-3 w-3" />
                {collectionDeltaPct}
              </span>
            </div>
            <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-ink tabular-nums sm:text-4xl">
              <AnimatedCounter value={collectedPaise} format="currency-paise" />
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              of{" "}
              <AnimatedCounter value={expectedPaise} format="currency-paise" />{" "}
              expected in the last {timeframe}
            </p>
          </div>

          {/* Distinct Non-Overlapping Business Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-lg bg-surface-elevated p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <AlertCircle className="h-3.5 w-3.5 text-status-error" />
                <span>Overdue payments</span>
              </div>
              <p className="mt-1.5 font-display text-xl font-bold text-ink tabular-nums">
                <AnimatedCounter value={overduePaise} format="currency-paise" />
              </p>
              <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                {overdueCount} renewals overdue
              </p>
            </div>

            <div className="rounded-lg bg-surface-elevated p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Clock className="h-3.5 w-3.5 text-status-pending" />
                <span>Pending instalments</span>
              </div>
              <p className="mt-1.5 font-display text-xl font-bold text-ink tabular-nums">
                <AnimatedCounter
                  value={partialBalancePaise}
                  format="currency-paise"
                />
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Remaining split dues
              </p>
            </div>

            <div className="col-span-2 rounded-lg bg-surface-elevated p-3.5 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Users className="h-3.5 w-3.5 text-accent-text" />
                <span>Gym members</span>
              </div>
              <p className="mt-1.5 font-display text-xl font-bold text-ink tabular-nums">
                <AnimatedCounter value={totalMembers} format="integer" />
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-status-warning tabular-nums">
                <ShieldAlert className="h-3 w-3 shrink-0" />
                <span>{unverifiedCount} to verify</span>
              </p>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}
