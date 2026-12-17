import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Download } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/state-views";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import type { MemberRecord, MembershipRecord } from "@/features/members/types";
import { fetchPaymentsWorkspace } from "@/features/payments/paymentsRepository";
import type {
  PaymentObligationRecord,
  PaymentRecord,
} from "@/features/payments/types";
import { downloadCsvFile, escapeCsvCell } from "@/lib/csv";
import { formatInrFromPaise } from "@/lib/currency";
import { todayIsoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

type DatePreset = "today" | "7d" | "30d" | "this_month" | "last_month" | "90d" | "custom";

function computePresetRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const to = todayIsoDate();
  if (preset === "today") return { from: to, to };
  if (preset === "7d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { from: d.toISOString().slice(0, 10), to };
  }
  if (preset === "this_month") {
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  if (preset === "last_month") {
    const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastPrev = new Date(firstThis.getTime() - 86400000);
    const firstPrev = new Date(lastPrev.getFullYear(), lastPrev.getMonth(), 1);
    return {
      from: firstPrev.toISOString().slice(0, 10),
      to: lastPrev.toISOString().slice(0, 10),
    };
  }
  if (preset === "30d") {
    const d = new Date(`${to}T00:00:00`);
    d.setDate(d.getDate() - 29);
    return { from: d.toISOString().slice(0, 10), to };
  }
  if (preset === "90d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 89);
    return { from: d.toISOString().slice(0, 10), to };
  }
  return { from: `${to.slice(0, 7)}-01`, to };
}

import { RevenueProfitSection } from "./RevenueProfitSection";
export function ReportsPage() {
  const { isAuthenticated, activeGym } = useAuth();
  const { tenant } = useDemoSession();
  const prefersReducedMotion = useReducedMotion();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const gymSlug = isAuthenticated ? (activeGym?.slug ?? "gym") : tenant.id;

  const [preset, setPreset] = useState<DatePreset>("this_month");
  const initialRange = computePresetRange("this_month");
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const [methodFilter, setMethodFilter] = useState<string>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [obligations, setObligations] = useState<PaymentObligationRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchPaymentsWorkspace(repoCtx);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setPayments(res.payments);
    setObligations(res.obligations);
    setMembers(res.members);
    setMemberships(res.memberships);
  }, [repoCtx]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  const handlePresetChange = (next: DatePreset) => {
    setPreset(next);
    if (next !== "custom") {
      const r = computePresetRange(next);
      setFromDate(r.from);
      setToDate(r.to);
    }
  };

  const planNames = useMemo(() => {
    const set = new Set<string>();
    for (const ms of memberships) set.add(ms.plan_name_snapshot);
    return Array.from(set).sort();
  }, [memberships]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (p.payment_date < fromDate || p.payment_date > toDate) return false;
      if (methodFilter !== "all" && p.method !== methodFilter) return false;
      if (planFilter !== "all" && p.plan_name_snapshot !== planFilter) return false;
      return true;
    });
  }, [payments, fromDate, toDate, methodFilter, planFilter]);

  const metrics = useMemo(() => {
    let grossPaise = 0;
    let reversalsPaise = 0;
    let cashPaise = 0;
    let upiPaise = 0;
    let rzpPaise = 0;

    for (const p of filteredPayments) {
      if (p.entry_type === "payment") {
        grossPaise += p.amount_paise;
        if (p.method === "cash") cashPaise += p.amount_paise;
        else if (p.method === "upi_direct") upiPaise += p.amount_paise;
        else if (p.method === "razorpay_link") rzpPaise += p.amount_paise;
      } else {
        reversalsPaise += p.amount_paise;
      }
    }

    const today = todayIsoDate();
    const weekOut = new Date();
    weekOut.setDate(weekOut.getDate() + 7);
    const weekOutIso = weekOut.toISOString().slice(0, 10);

    const oblByMs = new Map(obligations.map((o) => [o.membership_id, o]));
    let knownOutstandingPaise = 0;
    let overdueEstablishedPaise = 0;

    for (const ms of memberships) {
      if (ms.agreed_price_paise !== null && ms.status !== "cancelled") {
        const obl = oblByMs.get(ms.id);
        const bal = obl ? obl.balance_paise : ms.agreed_price_paise;
        knownOutstandingPaise += bal;
        if (bal > 0 && obl?.due_date && obl.due_date < today) {
          overdueEstablishedPaise += bal;
        }
      }
    }

    const activeMembersCount = new Set(
      memberships.filter((m) => m.status === "active").map((m) => m.member_id)
    ).size;
    const expiredCount = memberships.filter((m) => m.status === "expired").length;
    const upcomingExpiriesCount = memberships.filter(
      (m) => m.status === "active" && m.end_date && m.end_date >= today && m.end_date <= weekOutIso
    ).length;

    const newMembershipsCount = memberships.filter(
      (m) => !m.renewed_from_membership_id && m.created_at.slice(0, 10) >= fromDate && m.created_at.slice(0, 10) <= toDate
    ).length;
    const renewalsCount = memberships.filter(
      (m) => Boolean(m.renewed_from_membership_id) && m.created_at.slice(0, 10) >= fromDate && m.created_at.slice(0, 10) <= toDate
    ).length;

    const planCounts = new Map<string, number>();
    for (const ms of memberships) {
      if (ms.status === "active") {
        planCounts.set(ms.plan_name_snapshot, (planCounts.get(ms.plan_name_snapshot) ?? 0) + 1);
      }
    }

    return {
      grossPaise,
      netPaise: Math.max(0, grossPaise - reversalsPaise),
      knownOutstandingPaise,
      overdueEstablishedPaise,
      cashPaise,
      upiPaise,
      rzpPaise,
      activeMembersCount,
      expiredCount,
      upcomingExpiriesCount,
      newMembershipsCount,
      renewalsCount,
      planDistribution: Array.from(planCounts.entries()),
    };
  }, [filteredPayments, obligations, memberships, fromDate, toDate]);

  const exportMembersReport = () => {
    const header = "full_name,phone_e164,email,verification_status,joining_date";
    const lines = members.map((m) =>
      [m.full_name, m.phone_e164, m.email, m.record_verification_status, m.joining_date]
        .map(escapeCsvCell)
        .join(",")
    );
    downloadCsvFile(`${gymSlug}-members-report.csv`, `${header}\n${lines.join("\n")}\n`);
  };

  const exportPaymentsReport = () => {
    const header = "receipt_number,payment_date,member_name,plan,entry_type,method,amount_inr,remaining_balance_inr";
    const lines = filteredPayments.map((p) =>
      [
        p.receipt_number,
        p.payment_date,
        p.member_name,
        p.plan_name_snapshot,
        p.entry_type,
        p.method,
        Math.trunc(p.amount_paise / 100),
        Math.trunc(p.remaining_balance_after_paise / 100),
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    downloadCsvFile(`${gymSlug}-payments-report.csv`, `${header}\n${lines.join("\n")}\n`);
  };

  const exportOutstandingReport = () => {
    const header = "member_name,plan,agreed_inr,paid_inr,balance_inr,due_date";
    const oblByMs = new Map(obligations.map((o) => [o.membership_id, o]));
    const lines = memberships
      .filter((ms) => ms.agreed_price_paise !== null && ms.status !== "cancelled")
      .map((ms) => {
        const m = members.find((x) => x.id === ms.member_id);
        const obl = oblByMs.get(ms.id);
        const bal = obl ? obl.balance_paise : ms.agreed_price_paise!;
        if (bal <= 0) return null;
        return [
          m?.full_name ?? "Member",
          ms.plan_name_snapshot,
          Math.trunc(ms.agreed_price_paise! / 100),
          Math.trunc((obl?.amount_paid_paise ?? 0) / 100),
          Math.trunc(bal / 100),
          obl?.due_date ?? "",
        ]
          .map(escapeCsvCell)
          .join(",");
      })
      .filter(Boolean);
    downloadCsvFile(`${gymSlug}-outstanding-report.csv`, `${header}\n${lines.join("\n")}\n`);
  };

  const exportExpiriesReport = () => {
    const header = "member_name,plan,start_date,end_date,status";
    const lines = memberships.map((ms) => {
      const m = members.find((x) => x.id === ms.member_id);
      return [m?.full_name ?? "Member", ms.plan_name_snapshot, ms.start_date, ms.end_date, ms.status]
        .map(escapeCsvCell)
        .join(",");
    });
    downloadCsvFile(`${gymSlug}-expiries-report.csv`, `${header}\n${lines.join("\n")}\n`);
  };

  const motionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <motion.div {...motionProps} className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Reports
          </h1>
          <p className="text-xs text-ink-muted">
            {isAuthenticated ? activeGym?.name : `${tenant.brandName} (Demo)`} ·{" "}
            {fromDate} to {toDate}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["today", "Today"],
              ["7d", "Last 7 days"],
              ["30d", "Last 30 days"],
              ["this_month", "This month"],
              ["90d", "Last 90 days"],
              ["custom", "Custom"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handlePresetChange(key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                preset === key
                  ? "bg-accent text-accent-ink font-semibold"
                  : "bg-surface text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Date & Filters */}
      <div className="flex flex-wrap gap-2.5">
        {preset === "custom" && (
          <>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs text-ink"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs text-ink"
            />
          </>
        )}
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs text-ink"
        >
          <option value="all">All payment methods</option>
          <option value="cash">Cash</option>
          <option value="upi_direct">Direct UPI</option>
          <option value="razorpay_link">Razorpay</option>
        </select>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs text-ink"
        >
          <option value="all">All plans</option>
          {planNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load reports"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadData()}
        />
      ) : (
        <>
          {/* Financial Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-surface p-4">
              <p className="text-xs text-ink-muted">Total collections</p>
              <p className="mt-1 font-display text-xl font-bold text-ink tabular-nums">
                {formatInrFromPaise(metrics.grossPaise)}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-4">
              <p className="text-xs text-ink-muted">Net collections</p>
              <p className="mt-1 font-display text-xl font-bold text-accent-text tabular-nums">
                {formatInrFromPaise(metrics.netPaise)}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-4">
              <p className="text-xs text-ink-muted">Known outstanding</p>
              <p className="mt-1 font-display text-xl font-bold text-ink tabular-nums">
                {formatInrFromPaise(metrics.knownOutstandingPaise)}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-4">
              <p className="text-xs text-ink-muted">Overdue (established)</p>
              <p className="mt-1 font-display text-xl font-bold text-status-error tabular-nums">
                {formatInrFromPaise(metrics.overdueEstablishedPaise)}
              </p>
            </div>
          </div>

          {/* Channel & Membership Breakdown */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-surface p-4 space-y-2.5 text-xs tabular-nums">
              <h2 className="font-display text-sm font-semibold text-ink">
                Collections by method
              </h2>
              <div className="flex justify-between">
                <span className="text-ink-muted">Cash</span>
                <span className="font-semibold text-ink">
                  {formatInrFromPaise(metrics.cashPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Direct UPI</span>
                <span className="font-semibold text-ink">
                  {formatInrFromPaise(metrics.upiPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Razorpay</span>
                <span className="font-semibold text-ink">
                  {formatInrFromPaise(metrics.rzpPaise)}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-surface p-4 space-y-2.5 text-xs tabular-nums">
              <h2 className="font-display text-sm font-semibold text-ink">
                Membership activity
              </h2>
              <div className="flex justify-between">
                <span className="text-ink-muted">Active members</span>
                <span className="font-semibold text-ink">
                  {metrics.activeMembersCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">New / Renewals (range)</span>
                <span className="font-semibold text-ink">
                  {metrics.newMembershipsCount} new · {metrics.renewalsCount}{" "}
                  renewals
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">
                  Expired / Expiring in 7 days
                </span>
                <span className="font-semibold text-ink">
                  {metrics.expiredCount} expired ·{" "}
                  {metrics.upcomingExpiriesCount} upcoming
                </span>
              </div>
            </div>
          </div>

          {/* CSV Exports */}
          <div className="rounded-xl bg-surface p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-ink">
              Export CSV reports
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={exportMembersReport}
              >
                <Download className="h-3.5 w-3.5" />
                Members
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={exportPaymentsReport}
              >
                <Download className="h-3.5 w-3.5" />
                Payment history
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={exportOutstandingReport}
              >
                <Download className="h-3.5 w-3.5" />
                Outstanding balances
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={exportExpiriesReport}
              >
                <Download className="h-3.5 w-3.5" />
                Expiries &amp; renewals
              </Button>
            </div>
          </div>
          {activeGym?.id && (
            <RevenueProfitSection gymId={activeGym.id} isLive={true} />
          )}
        </>
      )}
    </motion.div>
  );
}
