import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Bell, CreditCard, UserPlus } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { useActiveRole } from "@/app/useActiveRole";
import { TrainerDashboard } from "./components/TrainerDashboard";
import { SetupChecklistCard } from "./components/SetupChecklistCard";
import { fetchDashboardMetrics } from "@/features/payments/paymentsRepository";
import type { DashboardLiveMetrics } from "@/features/payments/types";
import { formatInrFromPaise } from "@/lib/currency";
import { AnimatedCounter } from "./components/AnimatedCounter";
import {
  PrioritizedActions,
  type ActionFilterKey,
} from "./components/PrioritizedActions";
import { DEMO_DASHBOARD_DATA } from "./data/demoDashboardData";

export function DashboardPage() {
  const { isAuthenticated, user, activeGym } = useAuth();
  const { tenant } = useDemoSession();
  const { role } = useActiveRole();
  const prefersReducedMotion = useReducedMotion();
  const [actionFilter, setActionFilter] = useState<ActionFilterKey>("all");
  const [metrics, setMetrics] = useState<DashboardLiveMetrics>({
    netCollectionsMonthPaise: 0,
    activeMembersCount: 0,
    knownOutstandingPaise: 0,
    expiringWeekCount: 0,
    unverifiedCount: 0,
    totalMembersCount: 0,
  });

  useEffect(() => {
    if (role === "trainer") return;
    let active = true;
    const ctx = {
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    };
    const timer = window.setTimeout(() => {
      void fetchDashboardMetrics(ctx).then((res) => {
        if (active) setMetrics(res);
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isAuthenticated, activeGym?.id, tenant.id, role]);

  if (role === "trainer") {
    return <TrainerDashboard />;
  }

  const containerMotion = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
      };

  const displayName = isAuthenticated
    ? (user?.user_metadata?.full_name as string | undefined)?.trim()
    : tenant.ownerName.split(" ")[0];

  const gymSubtitle = isAuthenticated
    ? activeGym
      ? `${activeGym.name}${activeGym.locationLabel ? ` · ${activeGym.locationLabel}` : ""}`
      : "Owner account"
    : `${tenant.brandName} · ${tenant.locationLabel}`;

  const dataset =
    DEMO_DASHBOARD_DATA[tenant.id] ?? DEMO_DASHBOARD_DATA["demo-ironforge-blr"]!;
  const scheduledReminders =
    dataset.radar.jobs.find((j) => j.id === "job-pre-expiry")?.eligibleCount ??
    0;

  return (
    <motion.div {...containerMotion} className="space-y-6 sm:space-y-7">
      {/* 1. Compact Personal Greeting */}
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-ink-muted">{gymSubtitle}</p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {displayName ? `Hello, ${displayName}` : "Welcome back"}
        </h1>
      </div>

      {/* 2. Four Primary Business Metrics */}
      <section
        aria-label="Business summary"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <Link
          to="/payments"
          className="rounded-xl bg-surface p-4 transition-colors hover:bg-surface-elevated"
        >
          <p className="text-xs text-ink-muted">Collections this month</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink tabular-nums">
            {metrics.netCollectionsMonthPaise === null ? (
              <span className="text-base font-medium text-ink-muted">Restricted</span>
            ) : (
              <AnimatedCounter
                value={metrics.netCollectionsMonthPaise}
                format="currency-paise"
              />
            )}
          </p>
        </Link>

        <Link
          to="/members"
          className="rounded-xl bg-surface p-4 transition-colors hover:bg-surface-elevated"
        >
          <p className="text-xs text-ink-muted">Active members</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink tabular-nums">
            <AnimatedCounter value={metrics.activeMembersCount} format="integer" />
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            {metrics.totalMembersCount} total
          </p>
        </Link>

        <Link
          to="/pending-payments"
          className="rounded-xl bg-surface p-4 transition-colors hover:bg-surface-elevated"
        >
          <p className="text-xs text-ink-muted">Pending payments</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink tabular-nums">
            {metrics.knownOutstandingPaise === null ? (
              <span className="text-base font-medium text-ink-muted">Restricted</span>
            ) : (
              formatInrFromPaise(metrics.knownOutstandingPaise)
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Known balances
          </p>
        </Link>

        <Link
          to="/renewals"
          className="rounded-xl bg-surface p-4 transition-colors hover:bg-surface-elevated"
        >
          <p className="text-xs text-ink-muted">Expiring this week</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink tabular-nums">
            <AnimatedCounter value={metrics.expiringWeekCount} format="integer" />
          </p>
          <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
            {metrics.unverifiedCount} to verify
          </p>
        </Link>
      </section>

      {/* 3. Two Prominent Quick Actions */}
      <section aria-label="Quick actions" className="grid grid-cols-2 gap-3">
        <Link
          to="/members?action=add"
          className="flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl bg-accent px-4 py-3 font-display text-sm font-semibold text-accent-ink transition-transform active:scale-[0.99] hover:brightness-95"
        >
          <UserPlus className="h-4 w-4 shrink-0" />
          <span>Add Member</span>
        </Link>

        <Link
          to="/payments?action=record"
          className="flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl bg-surface px-4 py-3 font-display text-sm font-semibold text-ink transition-colors hover:bg-surface-elevated"
        >
          <CreditCard className="h-4 w-4 shrink-0 text-accent-text" />
          <span>Collect Payment</span>
        </Link>
      </section>

      {/* 4. Needs Your Attention / Setup Checklist */}
      {isAuthenticated ? (
        <section aria-label="Needs your attention" className="space-y-3">
          {metrics.totalMembersCount === 0 && (
            <SetupChecklistCard
              hasBranding={Boolean(activeGym?.name)}
              hasMembers={metrics.totalMembersCount > 0}
            />
          )}
          <div className="rounded-xl bg-surface p-4 space-y-2.5">
            <h2 className="font-display text-sm font-semibold text-ink">
              Needs your attention
            </h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <Link
                to="/pending-payments"
                className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2.5 text-xs transition-colors hover:bg-surface-elevated"
              >
                <span className="text-ink-muted">Outstanding dues</span>
                <span className="font-semibold text-ink tabular-nums">
                  {metrics.knownOutstandingPaise === null
                    ? "Restricted"
                    : formatInrFromPaise(metrics.knownOutstandingPaise)}
                </span>
              </Link>
              <Link
                to="/renewals"
                className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2.5 text-xs transition-colors hover:bg-surface-elevated"
              >
                <span className="text-ink-muted">Expiring this week</span>
                <span className="font-semibold text-ink tabular-nums">
                  {metrics.expiringWeekCount}
                </span>
              </Link>
              <Link
                to="/members"
                className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2.5 text-xs transition-colors hover:bg-surface-elevated"
              >
                <span className="text-ink-muted">Records to verify</span>
                <span className="font-semibold text-ink tabular-nums">
                  {metrics.unverifiedCount}
                </span>
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <PrioritizedActions
          actions={dataset.actions}
          gymBrandName={tenant.brandName}
          gymVpaHandle={tenant.vpaHandle}
          filter={actionFilter}
          onFilterChange={setActionFilter}
        />
      )}

      {/* 5. Compact Automatic-Reminders Summary */}
      <Link
        to="/automations"
        className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3.5 transition-colors hover:bg-surface-elevated"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-accent-text">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">Automatic reminders</p>
            <p className="truncate text-xs text-ink-muted tabular-nums">
              {isAuthenticated
                ? "Not configured yet"
                : `${scheduledReminders} scheduled · ${metrics.unverifiedCount} paused to verify · Off in demo`}
            </p>
          </div>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted" />
      </Link>
    </motion.div>
  );
}
