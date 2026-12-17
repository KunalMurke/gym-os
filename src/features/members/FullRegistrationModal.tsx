import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, UserPlus, X } from "lucide-react";
import {
  fetchMembersList,
  saveMemberRecord,
  createMembershipAgreement,
  type MembersRepositoryContext,
} from "./membersRepository";
import { submitManualPayment } from "@/features/payments/paymentsRepository";
import type { MembershipPlanRecord } from "./types";
import { formatInrFromPaise } from "@/lib/currency";
import { todayIsoDate } from "@/lib/dates";

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
import { useActiveRole } from "@/app/useActiveRole";

interface FullRegistrationModalProps {
  repoCtx: MembersRepositoryContext;
  plans: MembershipPlanRecord[];
  onClose: () => void;
  onQuickAdd: () => void;
  onCompleted: () => Promise<void>;
}

export function FullRegistrationModal({
  repoCtx,
  plans,
  onClose,
  onCompleted,
}: FullRegistrationModalProps) {
  const { role } = useActiveRole();
  const [addPlanNow, setAddPlanNow] = useState(true);
  const step = 1 as 1 | 2 | 3;

  // Step 1: Member Details
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  // Step 2: Membership
  const activePlans = plans.filter((p) => !p.is_archived);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(activePlans[0]?.id ?? "");
  const selectedPlan = activePlans.find((p) => p.id === selectedPlanId) ?? null;
  const [feeRupees, setFeeRupees] = useState<string>(
    activePlans[0] ? String(activePlans[0].default_price_paise / 100) : "1500"
  );
  const [startDate, setStartDate] = useState<string>(todayIsoDate());

  // Step 3: Payment
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi_direct" | "pay_later">("cash");
  const [amountReceivedRupees, setAmountReceivedRupees] = useState<string>(feeRupees);
  const [dueDate, setDueDate] = useState<string>(() => addDaysIso(todayIsoDate(), 7));
  const [activateOnPartial, setActivateOnPartial] = useState(false);

  useEffect(() => {
    if (!repoCtx.isLive || !repoCtx.gymId) return;
    let active = true;
    void import("@/lib/supabase").then(async ({ supabase }) => {
      if (!supabase || !active) return;
      const { data } = await supabase
        .from("gym_settings")
        .select("default_due_days_from_start")
        .eq("gym_id", repoCtx.gymId)
        .maybeSingle();
      if (active && data && typeof data.default_due_days_from_start === "number") {
        setDueDate(addDaysIso(startDate, data.default_due_days_from_start));
      }
    });
    return () => {
      active = false;
    };
  }, [repoCtx.isLive, repoCtx.gymId, startDate]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const feePaise = Math.max(0, Math.round((Number(feeRupees) || 0) * 100));
  const receivedPaise =
    paymentMode === "pay_later"
      ? 0
      : Math.min(feePaise, Math.max(0, Math.round((Number(amountReceivedRupees) || 0) * 100)));
  const pendingPaise = Math.max(0, feePaise - receivedPaise);

  const handlePlanChange = (planId: string) => {
    setSelectedPlanId(planId);
    const p = activePlans.find((item) => item.id === planId);
    if (p) {
      const nextFee = String(p.default_price_paise / 100);
      setFeeRupees(nextFee);
      setAmountReceivedRupees(nextFee);
    }
  };

  const handleSubmitFull = async () => {
    if (submitting) return;
    if (!fullName.trim() || !phone.trim()) {
      setErrorMsg("Full name and mobile number are required.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      let createdMember = (
        await fetchMembersList(repoCtx, {
          search: fullName.trim(),
          statusFilter: "all",
          page: 1,
          pageSize: 5,
        })
      ).rows.find((m) => m.full_name.toLowerCase() === fullName.trim().toLowerCase());

      if (!createdMember) {
        const { error: memErr } = await saveMemberRecord(repoCtx, {
          full_name: fullName.trim(),
          phone_e164: phone.trim(),
          email: email.trim() || null,
          notes: whatsappOptIn ? "WhatsApp consent obtained" : null,
          joining_date: startDate,
          record_verification_status: "verified",
        });
        if (memErr) throw new Error(memErr);

        const listRes = await fetchMembersList(repoCtx, {
          search: fullName.trim(),
          statusFilter: "all",
          page: 0,
          pageSize: 5,
        });
        createdMember = listRes.rows.find(
          (m) => m.full_name.toLowerCase() === fullName.trim().toLowerCase()
        );
      }

      if (!createdMember) {
        throw new Error("Member was saved, but could not be located to attach the membership plan.");
      }

      if (addPlanNow && createdMember) {
        const isFutureStart = startDate > todayIsoDate();
        const initialStatus = isFutureStart
          ? "pending_payment"
          : (paymentMode !== "pay_later" && receivedPaise >= feePaise) ||
              (role === "owner" && activateOnPartial)
            ? "active"
            : "pending_payment";

        const { error: msErr } = await createMembershipAgreement(repoCtx, {
          member_id: createdMember.id,
          plan_id: selectedPlanId || null,
          plan_name_snapshot: selectedPlan?.name ?? "Custom Membership",
          duration_value_snapshot: selectedPlan?.duration_value ?? 1,
          duration_unit_snapshot: selectedPlan?.duration_unit ?? "months",
          agreed_price_paise: feePaise,
          price_override_reason:
            selectedPlan && feePaise !== selectedPlan.default_price_paise
              ? "Registration price override"
              : null,
          start_date: startDate,
          end_date: null,
          renewed_from_membership_id: null,
          status: initialStatus,
          verification_status: "verified",
        });
        if (msErr) throw new Error(msErr);

        if (paymentMode !== "pay_later" && receivedPaise > 0) {
          // Record payment against the newly created membership
          const { supabase } = await import("@/lib/supabase");
          if (repoCtx.isLive && supabase) {
            const { data: msRows } = await supabase
              .from("memberships")
              .select("id")
              .eq("member_id", createdMember.id)
              .order("created_at", { ascending: false })
              .limit(1);
            const msId = msRows?.[0]?.id;
            if (msId) {
              await submitManualPayment(repoCtx, {
                membershipId: msId,
                amountPaise: receivedPaise,
                method: paymentMode,
                upiConfirmed: paymentMode === "upi_direct",
                externalReference: null,
                notes: "Initial registration payment",
                paymentDate: startDate,
                idempotencyKey: `reg-${msId}-${receivedPaise}`,
                activatePartialOverride: role === "owner" ? activateOnPartial : false,
              });
            }
          }
        }
      }

      await onCompleted();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="h-full w-full sm:max-w-lg border-l border-hairline bg-surface p-5 space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-accent-text" />
            <h2 className="font-display text-base font-bold text-ink">
              Add Member
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
            {errorMsg}
          </div>
        )}

        <label className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-3 py-2.5 text-xs font-medium text-ink">
          <span>Add Plan Now</span>
          <input
            type="checkbox"
            checked={addPlanNow}
            onChange={(e) => setAddPlanNow(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
        </label>

        <div className="space-y-4">
          <div className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile Number (e.g. 9876543210) *"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <label className="flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={whatsappOptIn}
                    onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  />
                  Member gave explicit WhatsApp consent
                </label>
              </div>

            {addPlanNow && (
              <div className="space-y-3">
                <label className="block text-xs text-ink-muted">Membership Plan</label>
                <select
                  value={selectedPlanId}
                  onChange={(e) => handlePlanChange(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                >
                  {activePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatInrFromPaise(p.default_price_paise)}
                    </option>
                  ))}
                  <option value="">Custom Membership</option>
                </select>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">
                      Membership Fee (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={feeRupees}
                      onChange={(e) => {
                        setFeeRupees(e.target.value);
                        setAmountReceivedRupees(e.target.value);
                      }}
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                </div>
              </div>
            )}

            {addPlanNow && (
              <div className="space-y-3">
                <div className="rounded-xl border border-hairline bg-canvas p-3 text-xs space-y-1">
                  <p className="font-semibold text-ink">
                    {fullName} • {selectedPlan?.name ?? "Custom Membership"}
                  </p>
                  <p className="text-ink-muted">
                    Total Membership Fee: {formatInrFromPaise(feePaise)}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["cash", "Cash"],
                      ["upi_direct", "Direct UPI"],
                      ["pay_later", "Pay Later"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMode(m)}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                        paymentMode === m
                          ? "border-accent bg-accent/15 text-ink"
                          : "border-hairline bg-canvas text-ink-muted"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {paymentMode !== "pay_later" && (
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">
                      Amount Received Today (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={feePaise / 100}
                      value={amountReceivedRupees}
                      onChange={(e) => setAmountReceivedRupees(e.target.value)}
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                    />
                  </div>
                )}

                <p className="text-xs font-medium text-ink">
                  Pending Balance: {formatInrFromPaise(pendingPaise)}
                </p>

                {pendingPaise > 0 && (
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">
                      Payment Due Date
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
                    />
                  </div>
                )}

                {pendingPaise > 0 && role === "owner" && (
                  <label className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={activateOnPartial}
                      onChange={(e) => setActivateOnPartial(e.target.checked)}
                    />
                    Activate membership now and collect remaining balance later
                  </label>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {}}
                  className="inline-flex items-center gap-1 rounded-xl border border-hairline px-3 py-2 text-xs text-ink"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitFull()}
                className="inline-flex items-center gap-1 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {submitting ? "Saving..." : "Complete Registration"}
              </button>
            </div>
          </div>
      </div>
    </div>
  );
}
