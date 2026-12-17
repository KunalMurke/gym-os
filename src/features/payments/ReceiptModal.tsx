import { Printer, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInrFromPaise } from "@/lib/currency";
import type { PaymentRecord } from "./types";

interface ReceiptModalProps {
  gymName: string;
  payment: PaymentRecord;
  onClose: () => void;
}

export function ReceiptModal({ gymName, payment, onClose }: ReceiptModalProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Payment receipt"
    >
      <div className="w-full max-w-md rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
          <div>
            <p className="text-[11px] font-medium text-ink-muted">
              Payment Receipt (Non-GST)
            </p>
            <h2 className="font-display text-lg font-bold text-ink">
              {gymName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer print:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 rounded-xl bg-surface-elevated p-4 text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Receipt ID</span>
            <span className="font-mono font-semibold text-ink">
              {payment.receipt_number}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Member</span>
            <span className="font-medium text-ink">
              {payment.member_name ?? "Member"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Membership</span>
            <span className="font-medium text-ink">
              {payment.plan_name_snapshot ?? "Membership"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Payment date</span>
            <span className="font-medium text-ink">{payment.payment_date}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Method</span>
            <span className="font-medium text-ink">
              {payment.method === "cash"
                ? "Cash"
                : payment.method === "upi_direct"
                  ? "Direct UPI"
                  : "Adjustment"}
            </span>
          </div>
          {payment.external_reference && (
            <div className="flex items-center justify-between">
              <span className="text-ink-muted">Reference</span>
              <span className="font-medium text-ink">
                {payment.external_reference}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-hairline pt-2.5">
            <span className="text-ink-muted">
              {payment.entry_type === "payment"
                ? "Amount received"
                : `Reversal (${payment.entry_type})`}
            </span>
            <span className="font-display text-base font-bold text-ink">
              {payment.entry_type === "payment" ? "" : "-"}
              {formatInrFromPaise(payment.amount_paise)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Remaining balance</span>
            <span className="font-semibold text-accent-text">
              {formatInrFromPaise(payment.remaining_balance_after_paise)}
            </span>
          </div>
          {(payment.is_reversed || payment.entry_type !== "payment") && (
            <div className="pt-1">
              <Badge variant="error">
                {payment.entry_type !== "payment"
                  ? `Reversal: ${payment.reversal_reason ?? payment.entry_type}`
                  : "Reversed"}
              </Badge>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 print:hidden">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="button" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print receipt
          </Button>
        </div>
      </div>
    </div>
  );
}
