import { useState } from "react";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { PtPackage } from "@/repositories/ptRepository";

interface AssignTrainerDrawerProps {
  gymId: string;
  members: Array<{ id: string; full_name: string }>;
  trainers: Array<{ id: string; display_name: string | null; invited_email: string | null }>;
  packages: PtPackage[];
  initialMemberId?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function AssignTrainerDrawer({
  gymId,
  members,
  trainers,
  packages,
  initialMemberId,
  onClose,
  onSuccess,
}: AssignTrainerDrawerProps) {
  const [mode, setMode] = useState<"general" | "paid_pt">("general");
  const [memberId, setMemberId] = useState(initialMemberId ?? "");
  const [primaryTrainerId, setPrimaryTrainerId] = useState("");
  const [secondaryTrainerId, setSecondaryTrainerId] = useState("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [goal, setGoal] = useState("");
  const [notes, setNotes] = useState("");

  // Paid PT fields
  const [pkgId, setPkgId] = useState("");
  const [agreedFee, setAgreedFee] = useState("6000");
  const [commissionOverride, setCommissionOverride] = useState("");
  const [paymentChoice, setPaymentChoice] = useState<"full" | "partial" | "later">("later");
  const [amountReceived, setAmountReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi_direct">("cash");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !memberId || !primaryTrainerId) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (mode === "general") {
        const { error } = await supabase.from("trainer_assignments").insert({
          gym_id: gymId,
          member_id: memberId,
          trainer_user_id: primaryTrainerId,
          is_primary: true,
          start_date: startDate,
          end_date: endDate || null,
          is_active: true,
          fitness_goal: goal.trim() || null,
          notes: notes.trim() || null,
        });
        if (error) throw error;

        if (secondaryTrainerId && secondaryTrainerId !== primaryTrainerId) {
          const { error: secErr } = await supabase.from("trainer_assignments").insert({
            gym_id: gymId,
            member_id: memberId,
            trainer_user_id: secondaryTrainerId,
            is_primary: false,
            start_date: startDate,
            end_date: endDate || null,
            is_active: true,
            fitness_goal: goal.trim() || null,
            notes: notes.trim() || null,
          });
          if (secErr) throw secErr;
        }
      } else {
        const pkg = packages.find((p) => p.id === pkgId) ?? null;
        const feePaise = Math.round(Number(agreedFee || 0) * 100);
        const { data: agRows, error: agErr } = await supabase.rpc(
          "create_pt_agreement_with_obligation",
          {
            p_gym_id: gymId,
            p_member_id: memberId,
            p_pt_package_id: pkg?.id ?? null,
            p_package_name_snapshot: pkg?.name ?? "Custom PT",
            p_package_type: pkg?.package_type ?? "duration",
            p_primary_trainer_user_id: primaryTrainerId,
            p_secondary_trainer_user_ids:
              secondaryTrainerId && secondaryTrainerId !== primaryTrainerId
                ? [secondaryTrainerId]
                : [],
            p_agreed_fee_paise: feePaise,
            p_start_date: startDate,
            p_end_date: endDate || null,
            p_purchased_sessions: pkg?.package_type === "session" ? pkg.session_count : null,
            p_commission_rate_override: commissionOverride ? Number(commissionOverride) : null,
            p_notes: notes.trim() || null,
            p_due_date: startDate,
          },
        );
        if (agErr) throw agErr;

        const obId = agRows?.[0]?.obligation_id;
        const payPaise =
          paymentChoice === "full"
            ? feePaise
            : paymentChoice === "partial"
              ? Math.round(Number(amountReceived || 0) * 100)
              : 0;

        if (obId && payPaise > 0) {
          const { error: payErr } = await supabase.rpc("record_pt_payment", {
            p_gym_id: gymId,
            p_obligation_id: obId,
            p_amount_paise: payPaise,
            p_method: paymentMethod,
            p_payment_date: startDate,
            p_external_reference: null,
            p_notes: "Initial PT payment",
            p_idempotency_key: `pt-init-${obId}-${crypto.randomUUID()}`,
            p_upi_confirmed: true,
          });
          if (payErr) throw payErr;
        }
      }

      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save assignment");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-hairline bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink">Assign Trainer</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode("general")}
            className={`rounded-lg px-3 py-2 text-xs font-semibold ${
              mode === "general"
                ? "bg-accent text-accent-ink"
                : "border border-hairline bg-canvas text-ink-muted"
            }`}
          >
            General Training
          </button>
          <button
            type="button"
            onClick={() => setMode("paid_pt")}
            className={`rounded-lg px-3 py-2 text-xs font-semibold ${
              mode === "paid_pt"
                ? "bg-accent text-accent-ink"
                : "border border-hairline bg-canvas text-ink-muted"
            }`}
          >
            Paid Personal Training
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-400">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-ink-muted">Member *</label>
            <select
              required
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
            >
              <option value="">Select member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-ink-muted">Primary Trainer *</label>
              <select
                required
                value={primaryTrainerId}
                onChange={(e) => setPrimaryTrainerId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
              >
                <option value="">Select...</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name || t.invited_email}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-ink-muted">Secondary (optional)</label>
              <select
                value={secondaryTrainerId}
                onChange={(e) => setSecondaryTrainerId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
              >
                <option value="">None</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name || t.invited_email}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-ink-muted">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-ink-muted">End Date (optional)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
              />
            </div>
          </div>

          {mode === "general" ? (
            <div>
              <label className="mb-1 block text-ink-muted">Fitness Goal</label>
              <input
                type="text"
                placeholder="e.g. Fat loss, Strength"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-ink-muted">PT Package</label>
                  <select
                    value={pkgId}
                    onChange={(e) => {
                      setPkgId(e.target.value);
                      const found = packages.find((p) => p.id === e.target.value);
                      if (found) setAgreedFee(String(found.fee_paise / 100));
                    }}
                    className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
                  >
                    <option value="">Custom PT</option>
                    {packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-ink-muted">Agreed Fee (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={agreedFee}
                    onChange={(e) => setAgreedFee(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-ink-muted">Commission Override % (optional)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  placeholder="Default trainer rate"
                  value={commissionOverride}
                  onChange={(e) => setCommissionOverride(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(["full", "partial", "later"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setPaymentChoice(opt)}
                    className={`rounded-lg py-1.5 font-semibold capitalize ${
                      paymentChoice === opt
                        ? "bg-accent text-accent-ink"
                        : "border border-hairline bg-canvas text-ink-muted"
                    }`}
                  >
                    {opt === "later" ? "Pay Later" : opt}
                  </button>
                ))}
              </div>

              {paymentChoice !== "later" && (
                <div className="grid grid-cols-2 gap-2">
                  {paymentChoice === "partial" && (
                    <input
                      type="number"
                      min={1}
                      placeholder="Amount (INR)"
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
                    />
                  )}
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as "cash" | "upi_direct")}
                    className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi_direct">Direct UPI</option>
                  </select>
                </div>
              )}
            </>
          )}

          <div>
            <label className="mb-1 block text-ink-muted">Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-accent py-2.5 text-xs font-semibold text-accent-ink disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : mode === "general"
                ? "Save General Assignment"
                : "Create Paid PT Subscription"}
          </button>
        </form>
      </div>
    </div>
  );
}
