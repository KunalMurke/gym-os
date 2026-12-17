import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import {
  CheckCircle2,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useActiveRole } from "@/app/useActiveRole";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/state-views";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import type { MemberRecord, MembershipRecord } from "@/features/members/types";
import { formatInrFromPaise } from "@/lib/currency";
import { todayIsoDate } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  fetchPaymentsPage,
  fetchPaymentsWorkspace,
  createRazorpayPaymentLink,
  submitManualPayment,
  submitPaymentReversal,
} from "./paymentsRepository";
import { ReceiptModal } from "./ReceiptModal";
import { PaymentApprovalsPanel } from "@/components/payments/PaymentApprovalsPanel";
import { EditPaymentModal } from "@/components/payments/EditPaymentModal";
import type {
  PaymentEntryType,
  PaymentObligationRecord,
  PaymentRecord,
} from "./types";

type HistoryFilter = "all" | "payment" | "reversals" | "cash" | "upi_direct";

export function PaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const returnToRef = useRef<string | null>(searchParams.get("returnTo"));
  const { isAuthenticated, activeGym } = useAuth();
  const { role } = useActiveRole();
  const isOwner = role === "owner";
  const { tenant } = useDemoSession();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const gymName = isAuthenticated
    ? (activeGym?.name ?? "Your gym")
    : tenant.brandName;

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [obligations, setObligations] = useState<PaymentObligationRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [page, setPage] = useState(0);
  const [totalPaymentsCount, setTotalPaymentsCount] = useState(0);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [periodSummary, setPeriodSummary] = useState({
    net: 0,
    cash: 0,
    upi: 0,
    online: 0,
  });

  // Record Payment Modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedMembershipId, setSelectedMembershipId] = useState("");
  const [amountInr, setAmountInr] = useState("");
  const [method, setMethod] = useState<"cash" | "upi_direct">("cash");
  const [upiConfirmed, setUpiConfirmed] = useState(false);
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [externalRef, setExternalRef] = useState("");
  const [notes, setNotes] = useState("");
  const [activatePartial, setActivatePartial] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Receipt & Reversal Modals
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [editTarget, setEditTarget] = useState<PaymentRecord | null>(null);
  const [reversingPayment, setReversingPayment] = useState<PaymentRecord | null>(null);
  const [reversalType, setReversalType] =
    useState<Extract<PaymentEntryType, "refund" | "correction">>("refund");
  const [reversalReason, setReversalReason] = useState("");
  const [reversalError, setReversalError] = useState<string | null>(null);

  const closeRecordModal = useCallback(() => {
    setRecordOpen(false);
    const returnTo = returnToRef.current;
    if (returnTo && returnTo.startsWith("/")) {
      navigate(returnTo);
    }
  }, [navigate]);

  const loadData = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);
    const [wsRes, pageRes] = await Promise.all([
      fetchPaymentsWorkspace(repoCtx),
      fetchPaymentsPage(repoCtx, {
        page,
        pageSize: 50,
        search,
        method: filter === "cash" || filter === "upi_direct" ? filter : "all",
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
    ]);
    setLoading(false);
    if (wsRes.error) {
      setErrorMsg(wsRes.error);
      return;
    }
    if (pageRes.error) {
      setErrorMsg(pageRes.error);
      return;
    }
    setPayments(pageRes.payments);
    setTotalPaymentsCount(pageRes.totalCount);
    setObligations(wsRes.obligations);
    setMembers(wsRes.members);
    setMemberships(wsRes.memberships);

    if (isOwner && repoCtx.isLive && supabase) {
      let sumQ = supabase
        .from("payments")
        .select("entry_type, amount_paise, method")
        .eq("gym_id", repoCtx.gymId);
      if (dateFrom) sumQ = sumQ.gte("payment_date", dateFrom);
      if (dateTo) sumQ = sumQ.lte("payment_date", dateTo);
      const { data: sumRows } = await sumQ;
      let net = 0;
      let cash = 0;
      let upi = 0;
      let online = 0;
      for (const p of (sumRows ?? []) as Array<{
        entry_type: string;
        amount_paise: number;
        method: string;
      }>) {
        const delta = p.entry_type === "payment" ? p.amount_paise : -p.amount_paise;
        net += delta;
        if (p.method === "cash") cash += delta;
        else if (p.method === "upi_direct") upi += delta;
        else online += delta;
      }
      setPeriodSummary({ net, cash, upi, online });
    }
  }, [repoCtx, page, search, filter, dateFrom, dateTo]);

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

  // Open Record Payment modal via query params (?action=record or ?memberId=...&membershipId=...)
  useEffect(() => {
    const action = searchParams.get("action");
    const mId = searchParams.get("memberId");
    const msId = searchParams.get("membershipId");
    if (action === "record" || mId) {
      const timer = window.setTimeout(() => {
        if (mId) setSelectedMemberId(mId);
        if (msId) setSelectedMembershipId(msId);
        setIdempotencyKey(crypto.randomUUID());
        setFormError(null);
        setRecordOpen(true);
        setSearchParams({}, { replace: true });
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [searchParams, setSearchParams]);

  const effectiveMemberId = selectedMemberId || members[0]?.id || "";

  const memberMemberships = useMemo(
    () =>
      memberships.filter(
        (ms) =>
          ms.member_id === effectiveMemberId &&
          ms.agreed_price_paise !== null &&
          ms.status !== "cancelled"
      ),
    [memberships, effectiveMemberId]
  );

  const activeMembership = useMemo(
    () => memberMemberships.find((ms) => ms.id === selectedMembershipId) ?? memberMemberships[0],
    [memberMemberships, selectedMembershipId]
  );

  const activeObligation = useMemo(
    () =>
      activeMembership
        ? obligations.find((o) => o.membership_id === activeMembership.id)
        : undefined,
    [obligations, activeMembership]
  );

  const agreedPaise = activeMembership?.agreed_price_paise ?? 0;
  const paidPaise = activeObligation?.amount_paid_paise ?? 0;
  const balancePaise = activeObligation
    ? activeObligation.balance_paise
    : agreedPaise;

  const openRecordModal = () => {
    const firstMember = members[0];
    setSelectedMemberId(firstMember?.id ?? "");
    setSelectedMembershipId("");
    setAmountInr("");
    setMethod("cash");
    setUpiConfirmed(false);
    setPaymentDate(todayIsoDate());
    setExternalRef("");
    setNotes("");
    setActivatePartial(false);
    setIdempotencyKey(crypto.randomUUID());
    setFormError(null);
    setRecordOpen(true);
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!activeMembership) {
      setFormError("Select a membership with an agreed price.");
      return;
    }

    const num = Number(amountInr);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError("Enter a positive payment amount.");
      return;
    }
    const amountPaise = Math.round(num * 100);
    if (amountPaise > balancePaise) {
      setFormError("Amount cannot exceed the remaining balance.");
      return;
    }
    if (method === "upi_direct" && !upiConfirmed) {
      setFormError("Please confirm that direct UPI funds were received.");
      return;
    }

    setSubmitting(true);
    const res = await submitManualPayment(repoCtx, {
      membershipId: activeMembership.id,
      amountPaise,
      method,
      upiConfirmed,
      paymentDate,
      externalReference: externalRef.trim() || null,
      notes: notes.trim() || null,
      idempotencyKey,
      activatePartialOverride: activatePartial,
    });
    setSubmitting(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }

    setRecordOpen(false);
    setSuccessBanner(`Payment recorded (${res.receiptNumber ?? "Receipt ready"}).`);
    void loadData();
  };

  const handleReversePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!reversingPayment) return;
    setReversalError(null);
    if (!reversalReason.trim()) {
      setReversalError("Reversal reason is required.");
      return;
    }
    const res = await submitPaymentReversal(repoCtx, {
      paymentId: reversingPayment.id,
      entryType: reversalType,
      reason: reversalReason.trim(),
    });
    if (res.error) {
      setReversalError(res.error);
      return;
    }
    setReversingPayment(null);
    setReversalReason("");
    setSuccessBanner("Payment reversal recorded.");
    void loadData();
  };

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (filter === "payment" && p.entry_type !== "payment") return false;
      if (filter === "reversals" && p.entry_type === "payment") return false;
      if (filter === "cash" && p.method !== "cash") return false;
      if (filter === "upi_direct" && p.method !== "upi_direct") return false;

      const q = search.trim().toLowerCase();
      if (q) {
        return (
          (p.member_name ?? "").toLowerCase().includes(q) ||
          p.receipt_number.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [payments, filter, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Payments
          </h1>
          <p className="text-xs text-ink-muted">
            {gymName} · Cash &amp; confirmed direct UPI ledger
          </p>
        </div>

        <Button type="button" size="sm" onClick={openRecordModal}>
          <Plus className="h-3.5 w-3.5" />
          Record Payment
        </Button>
      </div>

      {isOwner && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-surface p-3.5">
            <p className="text-[11px] text-ink-muted">Net collections</p>
            <p className="mt-1 font-display text-lg font-bold text-ink tabular-nums">
              {formatInrFromPaise(periodSummary.net)}
            </p>
          </div>
          <div className="rounded-xl bg-surface p-3.5">
            <p className="text-[11px] text-ink-muted">Cash</p>
            <p className="mt-1 font-display text-lg font-bold text-ink tabular-nums">
              {formatInrFromPaise(periodSummary.cash)}
            </p>
          </div>
          <div className="rounded-xl bg-surface p-3.5">
            <p className="text-[11px] text-ink-muted">Direct UPI</p>
            <p className="mt-1 font-display text-lg font-bold text-ink tabular-nums">
              {formatInrFromPaise(periodSummary.upi)}
            </p>
          </div>
          <div className="rounded-xl bg-surface p-3.5">
            <p className="text-[11px] text-ink-muted">Online</p>
            <p className="mt-1 font-display text-lg font-bold text-ink tabular-nums">
              {formatInrFromPaise(periodSummary.online)}
            </p>
          </div>
        </div>
      )}

      <PaymentApprovalsPanel />

      {successBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl bg-status-success/12 px-4 py-3 text-xs text-status-success"
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {successBanner}
          </span>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quick Date Presets */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["today", "Today"],
            ["yesterday", "Yesterday"],
            ["this_week", "This Week"],
            ["this_month", "This Month"],
            ["30d", "Last 30 Days"],
            ["last_month", "Last Month"],
            ["all", "All Time"],
          ] as const
        ).map(([presetKey, label]) => (
          <button
            key={presetKey}
            type="button"
            onClick={() => {
              const now = new Date();
              const iso = (d: Date) => d.toISOString().slice(0, 10);
              if (presetKey === "all") {
                setDateFrom("");
                setDateTo("");
              } else if (presetKey === "today") {
                const t = iso(now);
                setDateFrom(t);
                setDateTo(t);
              } else if (presetKey === "yesterday") {
                const y = new Date(now);
                y.setDate(y.getDate() - 1);
                const ys = iso(y);
                setDateFrom(ys);
                setDateTo(ys);
              } else if (presetKey === "this_week") {
                const s = new Date(now);
                s.setDate(s.getDate() - s.getDay());
                setDateFrom(iso(s));
                setDateTo(iso(now));
              } else if (presetKey === "this_month") {
                setDateFrom(`${iso(now).slice(0, 7)}-01`);
                setDateTo(iso(now));
              } else if (presetKey === "30d") {
                const s = new Date(now);
                s.setDate(s.getDate() - 29);
                setDateFrom(iso(s));
                setDateTo(iso(now));
              } else if (presetKey === "last_month") {
                const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                const last = new Date(now.getFullYear(), now.getMonth(), 0);
                setDateFrom(iso(first));
                setDateTo(iso(last));
              }
              setPage(0);
            }}
            className="rounded-full border border-hairline bg-surface px-3 py-1 text-xs text-ink-muted hover:bg-surface-elevated hover:text-ink"
          >
            {label}
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
            placeholder="Search member or receipt..."
            className="w-full rounded-lg border border-hairline bg-surface pl-9 pr-3 py-2 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(0);
            }}
            className="h-9 rounded-lg border border-hairline bg-surface px-2 text-xs text-ink"
          />
          <input
            type="date"
            aria-label="To date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(0);
            }}
            className="h-9 rounded-lg border border-hairline bg-surface px-2 text-xs text-ink"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={page === 0 || loading}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Prev
          </Button>
          <span className="text-xs text-muted-ink">
            Page {page + 1} / {Math.max(1, Math.ceil(totalPaymentsCount / 50))} ({totalPaymentsCount})
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={(page + 1) * 50 >= totalPaymentsCount || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["payment", "Payments"],
              ["reversals", "Reversals"],
              ["cash", "Cash"],
              ["upi_direct", "UPI"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                filter === key
                  ? "bg-accent text-accent-ink font-semibold"
                  : "bg-surface text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Payment History */}
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load payments"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadData()}
        />
      ) : filteredPayments.length === 0 ? (
        <EmptyState
          title="No payments recorded yet"
          description="Record a cash or confirmed direct UPI payment to issue a receipt."
          actionLabel="Record Payment"
          onAction={openRecordModal}
        />
      ) : (
        <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
          {filteredPayments.map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-semibold text-ink">
                    {p.member_name}
                  </span>
                  <Badge
                    variant={
                      p.entry_type === "payment"
                        ? p.is_reversed
                          ? "neutral"
                          : "success"
                        : "error"
                    }
                  >
                    {p.entry_type === "payment"
                      ? p.is_reversed
                        ? "Reversed"
                        : p.method === "cash"
                          ? "Cash"
                          : "Direct UPI"
                      : p.entry_type}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {p.receipt_number} · {p.payment_date} ·{" "}
                  {p.plan_name_snapshot}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <div className="text-left sm:text-right tabular-nums">
                  <p className="font-display text-sm font-bold text-ink">
                    {p.entry_type === "payment" ? "" : "-"}
                    {formatInrFromPaise(p.amount_paise)}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {p.entry_type === "payment"
                      ? "Balance after payment:"
                      : p.entry_type === "refund"
                        ? "Balance after refund:"
                        : "Balance after correction:"}{" "}
                    {formatInrFromPaise(p.remaining_balance_after_paise)}
                  </p>
                </div>

                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setReceiptPayment(p)}
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Receipt
                  </Button>
                  {p.entry_type === "payment" && !p.is_reversed && (
                    <>
                      {(p.method === "cash" || p.method === "upi_direct") && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditTarget(p)}
                        >
                          Edit
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setReversingPayment(p);
                          setReversalError(null);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reverse
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Record Payment Modal */}
      {recordOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Record payment"
        >
          <form
            onSubmit={handleRecordPayment}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">
                Record payment
              </h2>
              <button
                type="button"
                onClick={closeRecordModal}
                aria-label="Close payment modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-lg bg-status-error/12 px-3 py-2 text-xs text-status-error"
              >
                {formError}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Member
              </label>
              <select
                value={effectiveMemberId}
                onChange={(e) => {
                  setSelectedMemberId(e.target.value);
                  setSelectedMembershipId("");
                }}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} {m.phone_e164 ? `(${m.phone_e164})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Membership agreement
              </label>
              <select
                value={activeMembership?.id ?? ""}
                onChange={(e) => setSelectedMembershipId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              >
                {memberMemberships.length === 0 ? (
                  <option value="">No priced memberships</option>
                ) : (
                  memberMemberships.map((ms) => (
                    <option key={ms.id} value={ms.id}>
                      {ms.plan_name_snapshot} (
                      {formatInrFromPaise(ms.agreed_price_paise ?? 0)})
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeMembership ? (
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-elevated p-3 text-xs tabular-nums">
                <div>
                  <p className="text-ink-muted">Agreed</p>
                  <p className="font-semibold text-ink">
                    {formatInrFromPaise(agreedPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted">Paid</p>
                  <p className="font-semibold text-ink">
                    {formatInrFromPaise(paidPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-ink-muted">Balance</p>
                  <p className="font-bold text-accent-text">
                    {formatInrFromPaise(balancePaise)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-status-warning/12 px-3 py-2.5 text-xs text-ink">
                This member has no membership with an agreed price yet.{" "}
                <Link
                  to="/members"
                  onClick={closeRecordModal}
                  className="font-semibold text-accent-text underline"
                >
                  Assign a plan in Members →
                </Link>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Amount received (INR) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={amountInr}
                  onChange={(e) => setAmountInr(e.target.value)}
                  placeholder={
                    balancePaise > 0 ? String(Math.trunc(balancePaise / 100)) : ""
                  }
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Payment date
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMethod("cash");
                  setUpiConfirmed(false);
                }}
                className={cn(
                  "rounded-lg border py-2 text-xs font-semibold cursor-pointer",
                  method === "cash"
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-hairline bg-surface-elevated text-ink"
                )}
              >
                Cash
              </button>
              <button
                type="button"
                onClick={() => setMethod("upi_direct")}
                className={cn(
                  "rounded-lg border py-2 text-xs font-semibold cursor-pointer",
                  method === "upi_direct"
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-hairline bg-surface-elevated text-ink"
                )}
              >
                Direct UPI
              </button>
            </div>

            {method === "upi_direct" && (
              <label className="flex items-start gap-2 rounded-lg bg-surface-elevated p-3 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={upiConfirmed}
                  onChange={(e) => setUpiConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm that the direct UPI payment has actually been
                  received in the gym account.
                </span>
              </label>
            )}

            <input
              type="text"
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
              placeholder="UPI / receipt reference (optional)"
              className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-xs text-ink"
            />

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-xs text-ink"
            />

            <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={activatePartial}
                onChange={(e) => setActivatePartial(e.target.checked)}
              />
              <span>Activate membership even if partial balance remains</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={submitting || !activeMembership || balancePaise <= 0}
                onClick={async () => {
                  if (!activeMembership) return;
                  setFormError(null);
                  const res = await createRazorpayPaymentLink(repoCtx, activeMembership.id);
                  if (res.error) {
                    setFormError(res.error);
                  } else {
                    closeRecordModal();
                    setSuccessBanner(
                      `Payment link ready: ${res.shortUrl ?? "Created"}${!isAuthenticated ? " (Demo)" : ""}`
                    );
                  }
                }}
              >
                Create Payment Link
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeRecordModal}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !activeMembership || balancePaise <= 0}
                >
                  {submitting ? "Saving..." : "Confirm payment"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Reversal Modal */}
      {reversingPayment && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleReversePayment}
            className="w-full max-w-md rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-ink">
              Reverse payment ({reversingPayment.receipt_number})
            </h2>
            {reversalError && (
              <div className="rounded-lg bg-status-error/12 px-3 py-2 text-xs text-status-error">
                {reversalError}
              </div>
            )}
            <select
              value={reversalType}
              onChange={(e) =>
                setReversalType(e.target.value as "refund" | "correction")
              }
              className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
            >
              <option value="refund">Refund (money returned to member)</option>
              <option value="correction">
                Ledger correction (entry mistake)
              </option>
            </select>
            <textarea
              rows={2}
              required
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="Mandatory reason for reversal..."
              className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReversingPayment(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive">
                Confirm reversal
              </Button>
            </div>
          </form>
        </div>
      )}

      {receiptPayment && (
        <ReceiptModal
          gymName={gymName}
          payment={receiptPayment}
          onClose={() => setReceiptPayment(null)}
        />
      )}

      {editTarget && (
        <EditPaymentModal
          gymId={repoCtx.gymId}
          isLive={repoCtx.isLive}
          payment={{
            id: editTarget.id,
            memberName: members.find((m) => m.id === editTarget.member_id)?.full_name ?? "Member",
            amountPaise: editTarget.amount_paise,
            method: editTarget.method === "upi_direct" ? "upi_direct" : "cash",
            paymentDate: editTarget.payment_date,
            externalReference: editTarget.external_reference,
            notes: editTarget.notes,
          }}
          onClose={() => setEditTarget(null)}
          onSaved={loadData}
        />
      )}
    </div>
  );
}
