import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Clock, CreditCard, MessageSquare, Search, X } from "lucide-react";
import { useActiveRole } from "@/app/useActiveRole";
import { fetchPaymentsWorkspace, submitManualPayment } from "@/features/payments/paymentsRepository";
import type { PaymentObligationRecord } from "@/features/payments/types";
import type { MemberRecord, MembershipRecord } from "@/features/members/types";
import { formatInrFromPaise } from "@/lib/currency";
import { todayIsoDate } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import { WhatsAppTemplateModal } from "@/components/whatsapp/WhatsAppTemplateModal";

type FilterType =
  | "all"
  | "overdue"
  | "due_today"
  | "upcoming"
  | "no_due_date"
  | "partial"
  | "pending";

type SortType = "highest" | "oldest_due" | "name";

export function PendingPaymentsPage() {
  const { isLive, activeGymId, role, hasPermission } = useActiveRole();
  const [obligations, setObligations] = useState<PaymentObligationRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");
  const [sortBy, setSortBy] = useState<SortType>("highest");
  const [page, setPage] = useState(0);
  const [serverTotalGroups, setServerTotalGroups] = useState<number | null>(null);
  const [serverSummary, setServerSummary] = useState<{
    total_outstanding_paise: number;
    overdue_paise: number;
    due_today_paise: number;
    upcoming_paise: number;
    no_due_date_paise: number;
  } | null>(null);
  const [collectTarget, setCollectTarget] = useState<PaymentObligationRecord | null>(null);
  const [amountRupees, setAmountRupees] = useState("");
  const [method, setMethod] = useState<"cash" | "upi_direct">("cash");
  const [upiRef, setUpiRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [waTarget, setWaTarget] = useState<MemberRecord | null>(null);
  const [dueEditTarget, setDueEditTarget] = useState<PaymentObligationRecord | null>(null);
  const [newDueDate, setNewDueDate] = useState("");

  const loadData = useCallback(async () => {
    if (!activeGymId) return;
    setLoading(true);
    try {
      if (isLive && supabase && role === "owner") {
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          "get_pending_payments_page",
          {
            p_gym_id: activeGymId,
            p_search: search,
            p_filter: filter,
            p_sort: sortBy,
            p_page: page,
            p_page_size: 25,
          }
        );
        if (!rpcErr && rpcData) {
          const payload = rpcData as {
            summary: {
              total_outstanding_paise: number;
              overdue_paise: number;
              due_today_paise: number;
              upcoming_paise: number;
              no_due_date_paise: number;
            };
            total_groups: number;
            groups: Array<{
              member_id: string;
              member_name: string;
              member_phone: string;
              obligations: Array<{
                id: string;
                membership_id: string;
                total_due_paise: number;
                amount_paid_paise: number;
                balance_paise: number;
                due_date: string | null;
                status: string;
                plan_name_snapshot: string;
              }>;
            }>;
          };
          setServerSummary(payload.summary);
          setServerTotalGroups(payload.total_groups);
          const nextMembers: MemberRecord[] = [];
          const nextMemberships: MembershipRecord[] = [];
          const nextObligations: PaymentObligationRecord[] = [];
          for (const g of payload.groups ?? []) {
            nextMembers.push({
              id: g.member_id,
              gym_id: activeGymId,
              full_name: g.member_name,
              phone_e164: g.member_phone,
            } as MemberRecord);
            for (const ob of g.obligations ?? []) {
              nextMemberships.push({
                id: ob.membership_id,
                gym_id: activeGymId,
                member_id: g.member_id,
                plan_name_snapshot: ob.plan_name_snapshot,
              } as MembershipRecord);
              nextObligations.push({
                id: ob.id,
                gym_id: activeGymId,
                member_id: g.member_id,
                membership_id: ob.membership_id,
                total_due_paise: ob.total_due_paise,
                amount_paid_paise: ob.amount_paid_paise,
                balance_paise: ob.balance_paise,
                due_date: ob.due_date,
                status: ob.status as PaymentObligationRecord["status"],
              } as PaymentObligationRecord);
            }
          }
          setMembers(nextMembers);
          setMemberships(nextMemberships);
          setObligations(nextObligations);
          return;
        }
      }
      setServerSummary(null);
      setServerTotalGroups(null);
      const data = await fetchPaymentsWorkspace({ isLive, gymId: activeGymId });
      setObligations(data.obligations);
      setMembers(data.members);
      setMemberships(data.memberships);
    } finally {
      setLoading(false);
    }
  }, [isLive, activeGymId, role, search, filter, sortBy, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );
  const membershipById = useMemo(
    () => new Map(memberships.map((ms) => [ms.id, ms])),
    [memberships]
  );

  const today = todayIsoDate();

  const openObligations = useMemo(
    () => obligations.filter((o) => o.balance_paise > 0 && o.status !== "void"),
    [obligations]
  );

  const metrics = useMemo(() => {
    if (serverSummary) {
      return {
        totalOutstanding: serverSummary.total_outstanding_paise,
        overdue: serverSummary.overdue_paise,
        dueToday: serverSummary.due_today_paise,
        upcoming: serverSummary.upcoming_paise,
        noDueDate: serverSummary.no_due_date_paise,
      };
    }
    let totalOutstanding = 0;
    let overdue = 0;
    let dueToday = 0;
    let upcoming = 0;
    const memberIds = new Set<string>();

    for (const ob of openObligations) {
      totalOutstanding += ob.balance_paise;
      memberIds.add(ob.member_id);
      if (ob.due_date) {
        if (ob.due_date < today) overdue += ob.balance_paise;
        else if (ob.due_date === today) dueToday += ob.balance_paise;
        else upcoming += ob.balance_paise;
      }
    }
    return {
      totalOutstanding,
      memberCount: memberIds.size,
      overdue,
      dueToday,
      upcoming,
    };
  }, [openObligations, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return openObligations
      .filter((ob) => {
        const m = memberById.get(ob.member_id);
        if (q && !(m?.full_name.toLowerCase().includes(q) || (m?.phone_e164 ?? "").includes(q))) {
          return false;
        }
        if (filter === "overdue") return Boolean(ob.due_date && ob.due_date < today);
        if (filter === "due_today") return ob.due_date === today;
        if (filter === "upcoming") return Boolean(ob.due_date && ob.due_date > today);
        if (filter === "no_due_date") return !ob.due_date;
        if (filter === "partial") return ob.status === "partial";
        if (filter === "pending") return ob.status === "pending";
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "highest") return b.balance_paise - a.balance_paise;
        if (sortBy === "oldest_due") {
          return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
        }
        const nameA = memberById.get(a.member_id)?.full_name ?? "";
        const nameB = memberById.get(b.member_id)?.full_name ?? "";
        return nameA.localeCompare(nameB);
      });
  }, [openObligations, memberById, search, filter, sortBy, today]);

  const canDirectConfirm =
    role === "owner" || hasPermission("allow_direct_payment_confirmation");

  const handleCollectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!collectTarget || submitting) return;
    const paise = Math.round(Number(amountRupees) * 100);
    if (!Number.isFinite(paise) || paise <= 0 || paise > collectTarget.balance_paise) {
      setStatusMsg("Enter a valid amount up to the remaining balance.");
      return;
    }

    setSubmitting(true);
    setStatusMsg(null);
    try {
      if (!canDirectConfirm && isLive && supabase) {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData.user) return;
        const { error } = await supabase.from("payment_submissions").insert({
          gym_id: activeGymId,
          member_id: collectTarget.member_id,
          membership_id: collectTarget.membership_id,
          obligation_id: collectTarget.id,
          submitted_by: userData.user.id,
          amount_paise: paise,
          payment_method: method === "upi_direct" ? "upi" : "cash",
          reference_code: upiRef.trim() || null,
          notes: "Submitted from Pending Payments",
        });
        if (error) throw new Error(error.message);
        setStatusMsg("Payment submitted for owner approval.");
      } else {
        await submitManualPayment(
          { isLive, gymId: activeGymId },
          {
            membershipId: collectTarget.membership_id,
            amountPaise: paise,
            method,
            upiConfirmed: method === "upi_direct",
            externalReference: upiRef.trim() || null,
            notes: null,
            paymentDate: today,
            idempotencyKey: `pending-${collectTarget.id}-${Date.now()}`,
            activatePartialOverride: false,
          }
        );
        setStatusMsg(`Confirmed payment of ${formatInrFromPaise(paise)}.`);
        await loadData();
      }
      setCollectTarget(null);
      setAmountRupees("");
      setUpiRef("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Payment failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
          Pending Payments
        </h1>
        <p className="text-xs text-ink-muted">
          Verified outstanding balances derived from membership obligations and confirmed payments.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-hairline bg-surface px-4 py-3 text-xs font-medium text-ink">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <p className="text-xs text-ink-muted">Total Verified Outstanding</p>
          <p className="mt-1 text-xl font-bold text-ink">
            {formatInrFromPaise(metrics.totalOutstanding)}
          </p>
          <p className="text-[11px] text-ink-muted">{metrics.memberCount} members</p>
        </div>
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <p className="text-xs text-ink-muted">Overdue</p>
          <p className="mt-1 text-xl font-bold text-amber-500">
            {formatInrFromPaise(metrics.overdue)}
          </p>
        </div>
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <p className="text-xs text-ink-muted">Due Today</p>
          <p className="mt-1 text-xl font-bold text-ink">
            {formatInrFromPaise(metrics.dueToday)}
          </p>
        </div>
        <div className="rounded-2xl border border-hairline bg-surface p-4">
          <p className="text-xs text-ink-muted">Upcoming Dues</p>
          <p className="mt-1 text-xl font-bold text-ink">
            {formatInrFromPaise(metrics.upcoming)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            type="text"
            placeholder="Search member name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-hairline bg-surface pl-9 pr-3 py-2 text-xs text-ink"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as FilterType)}
          className="rounded-xl border border-hairline bg-surface px-3 py-2 text-xs text-ink"
        >
          <option value="all">All Outstanding</option>
          <option value="overdue">Overdue</option>
          <option value="due_today">Due Today</option>
          <option value="upcoming">Upcoming</option>
          <option value="no_due_date">Due Date Not Set</option>
          <option value="partial">Partially Paid</option>
          <option value="pending">Fully Unpaid</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortType)}
          className="rounded-xl border border-hairline bg-surface px-3 py-2 text-xs text-ink"
        >
          <option value="highest">Highest Outstanding</option>
          <option value="oldest_due">Oldest Due Date</option>
          <option value="name">Member Name</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs text-ink-muted">
          Loading pending payments...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs text-ink-muted">
          No outstanding balances match your current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.slice(page * 25, (page + 1) * 25).map((ob) => {
            const member = memberById.get(ob.member_id);
            const ms = membershipById.get(ob.membership_id);
            return (
              <div
                key={ob.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-ink">
                      {member?.full_name ?? "Member"}
                    </span>
                    <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-ink-muted border border-hairline">
                      {ob.status}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {ms?.plan_name_snapshot ?? "Membership"} • Total:{" "}
                    {formatInrFromPaise(ob.total_due_paise)} • Paid:{" "}
                    {formatInrFromPaise(ob.amount_paid_paise)}
                  </p>
                  <p className="text-xs text-ink-muted flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Due Date: {ob.due_date ?? "Not set"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-ink mr-2">
                    {formatInrFromPaise(ob.balance_paise)}
                  </span>
                  {member && (
                    <button
                      type="button"
                      onClick={() => setWaTarget(member)}
                      className="inline-flex items-center gap-1 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Remind
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDueEditTarget(ob);
                      setNewDueDate(ob.due_date ?? today);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
                  >
                    Edit Due Date
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCollectTarget(ob);
                      setAmountRupees(String(ob.balance_paise / 100));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {canDirectConfirm ? "Collect Payment" : "Submit Payment"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {((serverTotalGroups ?? filtered.length) > 25 || page > 0) && (
        <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-2.5 text-xs text-ink-muted">
          <span>
            Page {page + 1} / {Math.max(1, Math.ceil((serverTotalGroups ?? filtered.length) / 25))} ({serverTotalGroups ?? filtered.length} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-hairline px-3 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={(page + 1) * 25 >= (serverTotalGroups ?? filtered.length)}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-hairline px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {collectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleCollectSubmit}
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">
                {canDirectConfirm ? "Collect Payment" : "Submit Payment for Approval"}
              </h3>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-hairline bg-canvas p-3 text-xs space-y-1">
              <p className="font-semibold text-ink">
                {memberById.get(collectTarget.member_id)?.full_name ?? "Member"}
              </p>
              <p className="text-ink-muted">
                Membership Fee: {formatInrFromPaise(collectTarget.total_due_paise)} • Already Paid:{" "}
                {formatInrFromPaise(collectTarget.amount_paid_paise)}
              </p>
              <p className="font-medium text-ink">
                Pending Balance: {formatInrFromPaise(collectTarget.balance_paise)}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-ink-muted">Amount Received (INR)</label>
                <button
                  type="button"
                  onClick={() => setAmountRupees(String(collectTarget.balance_paise / 100))}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  Full Balance
                </button>
              </div>
              <input
                type="number"
                required
                min="1"
                max={collectTarget.balance_paise / 100}
                step="1"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMethod("cash")}
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  method === "cash"
                    ? "border-accent bg-accent/15 text-ink"
                    : "border-hairline bg-canvas text-ink-muted"
                }`}
              >
                Cash
              </button>
              <button
                type="button"
                onClick={() => setMethod("upi_direct")}
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  method === "upi_direct"
                    ? "border-accent bg-accent/15 text-ink"
                    : "border-hairline bg-canvas text-ink-muted"
                }`}
              >
                Direct UPI
              </button>
            </div>

            {method === "upi_direct" && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-ink-muted">
                  Record Direct UPI only after confirming receipt in your UPI app.
                </p>
                <input
                  type="text"
                  placeholder="UPI Reference / UTR (optional)"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink disabled:opacity-50"
            >
              {submitting
                ? "Processing..."
                : canDirectConfirm
                  ? `Confirm ₹${amountRupees || "0"}`
                  : `Submit ₹${amountRupees || "0"} for Approval`}
            </button>
          </form>
        </div>
      )}

      {dueEditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newDueDate) return;
              if (isLive && supabase) {
                const { error } = await supabase.rpc("update_obligation_due_date", {
                  p_gym_id: activeGymId,
                  p_obligation_id: dueEditTarget.id,
                  p_due_date: newDueDate,
                  p_reason: "Owner due-date override",
                });
                if (error) {
                  setStatusMsg(`Due date update failed: ${error.message}`);
                  return;
                }
              }
              setObligations((prev) =>
                prev.map((o) =>
                  o.id === dueEditTarget.id ? { ...o, due_date: newDueDate } : o
                )
              );
              setStatusMsg(`Due date updated to ${newDueDate}.`);
              setDueEditTarget(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-hairline bg-surface p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-ink">Edit Payment Due Date</h3>
            <input
              type="date"
              required
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDueEditTarget(null)}
                className="rounded-xl border border-hairline px-3 py-1.5 text-xs text-ink-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink"
              >
                Save Due Date
              </button>
            </div>
          </form>
        </div>
      )}

      {waTarget && (
        <WhatsAppTemplateModal
          memberName={waTarget.full_name}
          phoneE164={waTarget.phone_e164}
          onClose={() => setWaTarget(null)}
        />
      )}
    </div>
  );
}
