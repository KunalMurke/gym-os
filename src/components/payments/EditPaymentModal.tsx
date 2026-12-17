import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatInrFromPaise } from "@/lib/currency";

interface EditPaymentModalProps {
  gymId: string;
  isLive: boolean;
  payment: {
    id: string;
    memberName: string;
    amountPaise: number;
    method: "cash" | "upi_direct";
    paymentDate: string;
    externalReference: string | null;
    notes: string | null;
  };
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function EditPaymentModal({
  gymId,
  isLive,
  payment,
  onClose,
  onSaved,
}: EditPaymentModalProps) {
  const [amountRupees, setAmountRupees] = useState(String(payment.amountPaise / 100));
  const [method, setMethod] = useState<"cash" | "upi_direct">(payment.method);
  const [paymentDate, setPaymentDate] = useState(payment.paymentDate);
  const [reference, setReference] = useState(payment.externalReference ?? "");
  const [notes, setNotes] = useState(payment.notes ?? "");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [opId] = useState(() => crypto.randomUUID());

  const newPaise = Math.round((Number(amountRupees) || 0) * 100);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!Number.isFinite(newPaise) || newPaise <= 0) {
      setErrorMsg("Corrected amount must be greater than ₹0.");
      return;
    }
    if (!reason.trim()) {
      setErrorMsg("A correction reason is required.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (isLive && supabase) {
        const { error } = await supabase.rpc("edit_manual_payment", {
          p_gym_id: gymId,
          p_payment_id: payment.id,
          p_new_amount_paise: newPaise,
          p_new_method: method,
          p_new_payment_date: paymentDate,
          p_new_reference: reference.trim() || null,
          p_new_notes: notes.trim() || null,
          p_reason: reason.trim(),
          p_idempotency_key: `ui-edit-${payment.id}-${opId}`,
        });
        if (error) throw new Error(error.message);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to edit payment.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">
            Edit Payment — {payment.memberName}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-hairline bg-canvas p-3 text-xs space-y-1">
          <p className="text-ink-muted">
            Original Amount: <span className="font-semibold text-ink">{formatInrFromPaise(payment.amountPaise)}</span>
          </p>
          <p className="text-ink-muted">
            Corrected Amount: <span className="font-semibold text-ink">{formatInrFromPaise(newPaise)}</span>
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-ink-muted mb-1">Amount (INR)</label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs text-ink-muted mb-1">Payment Date</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            />
          </div>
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

        <input
          type="text"
          placeholder="Reference / UTR (optional)"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
        />
        <input
          type="text"
          placeholder="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
        />
        <input
          type="text"
          required
          placeholder="Correction reason (required) *"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink disabled:opacity-50"
        >
          {submitting ? "Applying Atomic Correction..." : "Save Payment Correction"}
        </button>
      </form>
    </div>
  );
}
