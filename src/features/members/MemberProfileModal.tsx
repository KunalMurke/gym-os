import { useEffect, useState } from "react";
import { CreditCard, Edit3, MessageSquare, RefreshCw, X } from "lucide-react";
import type { MemberRecord, MembershipRecord } from "./types";
import type { PaymentObligationRecord, PaymentRecord } from "@/features/payments/types";
import { formatInrFromPaise } from "@/lib/currency";
import { useActiveRole } from "@/app/useActiveRole";
import { supabase } from "@/lib/supabase";

interface MemberProfileModalProps {
  member: MemberRecord;
  memberships: MembershipRecord[];
  obligations: PaymentObligationRecord[];
  payments: PaymentRecord[];
  onClose: () => void;
  onEditDetails: () => void;
  onCollectPayment: (membershipId: string) => void;
  onRenewMembership: () => void;
  onWhatsApp: () => void;
}

export function MemberProfileModal({
  member,
  memberships,
  obligations,
  payments,
  onClose,
  onEditDetails,
  onCollectPayment,
  onRenewMembership,
  onWhatsApp,
}: MemberProfileModalProps) {
  const { role, isLive, activeGymId } = useActiveRole();
  const isTrainer = role === "trainer";
  const [tab, setTab] = useState<"overview" | "memberships" | "payments">("overview");
  const [liveObs, setLiveObs] = useState<PaymentObligationRecord[]>(obligations);
  const [livePays, setLivePays] = useState<PaymentRecord[]>(payments);
  const [loadingFin, setLoadingFin] = useState(false);

  useEffect(() => {
    if (isTrainer || !isLive || !supabase || !activeGymId) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingFin(true);
      const [{ data: obRows }, { data: payRows }] = await Promise.all([
        supabase!
          .from("payment_obligations")
          .select("*")
          .eq("gym_id", activeGymId)
          .eq("member_id", member.id),
        supabase!
          .from("payments")
          .select("*")
          .eq("gym_id", activeGymId)
          .eq("member_id", member.id)
          .order("created_at", { ascending: false }),
      ]);
      if (!active) return;
      if (obRows) setLiveObs(obRows as PaymentObligationRecord[]);
      if (payRows) setLivePays(payRows as PaymentRecord[]);
      setLoadingFin(false);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isTrainer, isLive, activeGymId, member.id]);

  const latestMs = memberships[0] ?? null;
  const latestOb = latestMs
    ? liveObs.find((o) => o.membership_id === latestMs.id) ?? null
    : null;
  const totalOutstandingPaise = liveObs.reduce((s, o) => s + o.balance_paise, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="h-full w-full sm:max-w-xl border-l border-hairline bg-surface p-5 space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              {member.full_name}
            </h2>
            <p className="text-xs text-ink-muted">
              {member.phone_e164 ?? "No phone"} {member.email ? `• ${member.email}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-hairline pb-2">
          {(
            [
              ["overview", "Overview"],
              ["memberships", "Membership History"],
              ...(isTrainer ? [] : ([["payments", "Payment History"]] as const)),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === id
                  ? "bg-accent text-accent-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-1 text-xs">
                <p className="text-ink-muted">Membership Status</p>
                <p className="font-semibold text-ink">
                  {latestMs ? latestMs.status : "Pending setup"}
                </p>
                {latestMs && (
                  <p className="text-ink-muted">
                    {latestMs.plan_name_snapshot} • {latestMs.start_date ?? "?"} →{" "}
                    {latestMs.end_date ?? "?"}
                  </p>
                )}
              </div>

              {!isTrainer && (
                <div className="rounded-xl border border-hairline bg-canvas p-3 space-y-1 text-xs">
                  <p className="text-ink-muted">Payment Status</p>
                  {loadingFin ? (
                    <p className="text-ink-muted">Loading financial summary...</p>
                  ) : (
                    <>
                      <p className="font-semibold text-ink">
                        {latestOb
                          ? latestOb.status === "paid"
                            ? "Paid in Full"
                            : latestOb.status === "partial"
                              ? "Partially Paid"
                              : "Unpaid"
                          : "No membership"}
                      </p>
                      {latestOb && (
                        <p className="text-ink-muted">
                          Fee: {formatInrFromPaise(latestOb.total_due_paise)} • Paid:{" "}
                          {formatInrFromPaise(latestOb.amount_paid_paise)} • Due:{" "}
                          {formatInrFromPaise(latestOb.balance_paise)}
                        </p>
                      )}
                      <p className="text-ink-muted">
                        Total Member Outstanding: {formatInrFromPaise(totalOutstandingPaise)}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onEditDetails}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Details
              </button>
              {!isTrainer && latestOb && latestOb.balance_paise > 0 && latestMs && (
                <button
                  type="button"
                  onClick={() => onCollectPayment(latestMs.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Collect Payment
                </button>
              )}
              {!isTrainer && (
                <button
                  type="button"
                  onClick={onRenewMembership}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Renew Membership
                </button>
              )}
              <button
                type="button"
                onClick={onWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                WhatsApp
              </button>
            </div>
          </div>
        )}

        {tab === "memberships" && (
          <div className="space-y-2">
            {memberships.length === 0 ? (
              <p className="text-xs text-ink-muted">No memberships recorded yet.</p>
            ) : (
              memberships.map((ms) => (
                <div
                  key={ms.id}
                  className="flex items-center justify-between rounded-xl border border-hairline bg-canvas p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">{ms.plan_name_snapshot}</p>
                    <p className="text-ink-muted">
                      {ms.start_date ?? "?"} → {ms.end_date ?? "?"}
                    </p>
                  </div>
                  <span className="rounded-full border border-hairline px-2 py-0.5 text-[11px] text-ink">
                    {ms.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "payments" && !isTrainer && (
          <div className="space-y-2">
            {livePays.length === 0 ? (
              <p className="text-xs text-ink-muted">No confirmed payments recorded yet.</p>
            ) : (
              livePays.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-hairline bg-canvas p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {formatInrFromPaise(p.amount_paise)} ({p.entry_type})
                    </p>
                    <p className="text-ink-muted">
                      {p.payment_date} • {p.method} • {p.receipt_number}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
