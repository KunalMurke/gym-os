import { useEffect, useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";

interface PaymentSubmissionItem {
  id: string;
  member_id: string;
  member_name?: string;
  submitted_by?: string | null;
  submitted_by_name?: string;
  amount_paise: number;
  payment_method: string;
  reference_code: string | null;
  notes: string | null;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
}

const DEMO_SUBMISSIONS: PaymentSubmissionItem[] = [
  {
    id: "sub-demo-1",
    member_id: "Aarav Sharma",
    amount_paise: 150000,
    payment_method: "upi",
    reference_code: "UPI-409281",
    notes: "Collected at front desk by Manager",
    status: "pending",
    rejection_reason: null,
    created_at: new Date().toISOString(),
  },
];

export function PaymentApprovalsPanel() {
  const { isLive, activeGymId, role, hasPermission } = useActiveRole();
  const [submissions, setSubmissions] = useState<PaymentSubmissionItem[]>(
    isLive ? [] : DEMO_SUBMISSIONS
  );
  const [amountRupees, setAmountRupees] = useState("");
  const [memberLabel, setMemberLabel] = useState("");
  const [method, setMethod] = useState<"cash" | "upi" | "card" | "bank_transfer">("upi");
  const [refCode, setRefCode] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isLive || !client || !activeGymId) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const { data } = await client
        .from("payment_submissions")
        .select(
          "id, member_id, submitted_by, amount_paise, payment_method, reference_code, notes, status, rejection_reason, created_at"
        )
        .eq("gym_id", activeGymId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (active && data) {
        const rows = data as PaymentSubmissionItem[];
        const memberIds = Array.from(new Set(rows.map((r) => r.member_id).filter(Boolean)));
        const staffIds = Array.from(
          new Set(rows.map((r) => r.submitted_by).filter((v): v is string => Boolean(v)))
        );
        let nameMap: Record<string, string> = {};
        let staffMap: Record<string, string> = {};
        if (memberIds.length > 0) {
          const { data: mRows } = await client
            .from("members")
            .select("id, full_name")
            .eq("gym_id", activeGymId)
            .in("id", memberIds);
          nameMap = Object.fromEntries(
            ((mRows ?? []) as Array<{ id: string; full_name: string }>).map((m) => [m.id, m.full_name])
          );
        }
        if (staffIds.length > 0) {
          const { data: sRows } = await client
            .from("gym_users")
            .select("auth_user_id, display_name")
            .eq("gym_id", activeGymId)
            .in("auth_user_id", staffIds);
          staffMap = Object.fromEntries(
            ((sRows ?? []) as Array<{ auth_user_id: string; display_name: string | null }>).map((s) => [
              s.auth_user_id,
              s.display_name ?? "Staff",
            ])
          );
        }
        if (active) {
          setSubmissions(
            rows.map((r) => ({
              ...r,
              member_name: nameMap[r.member_id] ?? r.member_id,
              submitted_by_name: r.submitted_by ? (staffMap[r.submitted_by] ?? "Staff") : "Staff",
            }))
          );
        }
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isLive, activeGymId]);

  const handleManagerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rupees = Number(amountRupees);
    if (!Number.isFinite(rupees) || rupees <= 0) return;
    const amountPaise = Math.round(rupees * 100);

    if (isLive && supabase && activeGymId) {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;
      const { data, error } = await supabase
        .from("payment_submissions")
        .insert({
          gym_id: activeGymId,
          member_id: memberLabel.trim(),
          submitted_by: userData.user.id,
          amount_paise: amountPaise,
          payment_method: method,
          reference_code: refCode.trim() || null,
          notes: "Submitted by manager for owner approval",
        })
        .select(
          "id, member_id, submitted_by, amount_paise, payment_method, reference_code, notes, status, rejection_reason, created_at"
        )
        .single();
      if (error) {
        setStatusMsg(`Submission failed: ${error.message}`);
        return;
      }
      if (data) setSubmissions((prev) => [data as PaymentSubmissionItem, ...prev]);
    } else {
      setSubmissions((prev) => [
        {
          id: `sub-${Date.now()}`,
          member_id: memberLabel.trim() || "Demo Member",
          amount_paise: amountPaise,
          payment_method: method,
          reference_code: refCode.trim() || null,
          notes: "Submitted by manager (Pending Owner Approval)",
          status: "pending",
          rejection_reason: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setAmountRupees("");
    setMemberLabel("");
    setRefCode("");
    setStatusMsg("Payment submitted for owner approval (does not affect confirmed ledger yet).");
  };

  const handleOwnerReview = async (
    id: string,
    action: "approve" | "reject"
  ) => {
    if (isLive && supabase) {
      const { error } = await supabase.rpc("review_payment_submission", {
        p_submission_id: id,
        p_action: action,
        p_rejection_reason:
          action === "reject" ? "Rejected by gym owner during review" : null,
      });
      if (error) {
        setStatusMsg(`Review failed: ${error.message}`);
        return;
      }
    }
    setSubmissions((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              status: action === "approve" ? "approved" : "rejected",
              rejection_reason:
                action === "reject" ? "Rejected by gym owner" : null,
            }
          : s
      )
    );
    setStatusMsg(
      action === "approve"
        ? "Payment approved and recorded in confirmed ledger."
        : "Payment rejected and flagged for reconciliation."
    );
  };

  const canDirectConfirm =
    role === "owner" || hasPermission("allow_direct_payment_confirmation");
  const pendingCount = submissions.filter((s) => s.status === "pending").length;

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-accent-text" />
          <h2 className="text-sm font-semibold text-ink">
            {role === "owner"
              ? `Pending Staff Payment Approvals (${pendingCount})`
              : "Manager Payment Submissions"}
          </h2>
        </div>
        {role === "manager" && !canDirectConfirm && (
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs text-amber-400">
            Requires Owner Approval
          </span>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink">
          {statusMsg}
        </div>
      )}

      {role === "manager" && !canDirectConfirm && (
        <form onSubmit={handleManagerSubmit} className="grid gap-3 sm:grid-cols-5">
          <input
            type="text"
            required
            placeholder={isLive ? "Member UUID" : "Member Name"}
            value={memberLabel}
            onChange={(e) => setMemberLabel(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-xs text-[#F4F6F1]"
          />
          <input
            type="number"
            required
            min="1"
            placeholder="Amount (INR)"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-xs text-[#F4F6F1]"
          />
          <select
            value={method}
            onChange={(e) =>
              setMethod(e.target.value as "cash" | "upi" | "card" | "bank_transfer")
            }
            className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-xs text-[#F4F6F1]"
          >
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
          <input
            type="text"
            placeholder="Ref / UTR"
            value={refCode}
            onChange={(e) => setRefCode(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-xs text-[#F4F6F1]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#C6FF38] px-3 py-2 text-xs font-semibold text-[#090B0A]"
          >
            Submit for Approval
          </button>
        </form>
      )}

      <div className="space-y-2">
        {submissions.length === 0 ? (
          <p className="text-xs text-[#8C968D]">No pending staff payment submissions.</p>
        ) : (
          submissions.map((sub) => (
            <div
              key={sub.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090B0A] p-3 text-xs"
            >
              <div>
                <p className="font-medium text-[#F4F6F1]">
                  ₹{(sub.amount_paise / 100).toLocaleString("en-IN")} •{" "}
                  {sub.payment_method.toUpperCase()} ({sub.member_id})
                </p>
                <p className="text-[#8C968D]">
                  {sub.reference_code ? `Ref: ${sub.reference_code} • ` : ""}
                  Status: {sub.status}
                </p>
              </div>
              {role === "owner" && sub.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleOwnerReview(sub.id, "approve")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#C6FF38] px-3 py-1.5 font-semibold text-[#090B0A]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOwnerReview(sub.id, "reject")}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 px-3 py-1.5 text-amber-400"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
