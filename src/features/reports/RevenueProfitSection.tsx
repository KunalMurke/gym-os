import { useEffect, useState } from "react";
import { Download, Plus, RefreshCw, TrendingUp, XCircle } from "lucide-react";
import {
  cancelGymExpense,
  createGymExpense,
  createRecurringTemplate,
  fetchGymExpenses,
  fetchMonthlyRevenueProfitSummary,
  fetchRecurringTemplates,
  fetchSixMonthSeries,
  type GymExpense,
  type MonthlyRevenueProfitSummary,
  type RecurringExpenseTemplate,
  type SixMonthSeriesPoint,
} from "@/repositories/revenueProfitRepository";

const formatINR = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);

interface RevenueProfitSectionProps {
  gymId: string;
  isLive: boolean;
}

export function RevenueProfitSection({ gymId, isLive }: RevenueProfitSectionProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [summary, setSummary] = useState<MonthlyRevenueProfitSummary | null>(null);
  const [series, setSeries] = useState<SixMonthSeriesPoint[]>([]);
  const [expenses, setExpenses] = useState<GymExpense[]>([]);
  const [templates, setTemplates] = useState<RecurringExpenseTemplate[]>([]);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showAddTemplate, setShowAddTemplate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add Expense form
  const [expName, setExpName] = useState("");
  const [expCategory, setExpCategory] = useState("Rent");
  const [expClass, setExpClass] = useState<"fixed" | "variable">("fixed");
  const [expAmount, setExpAmount] = useState("");
  const [expMethod, setExpMethod] = useState<"cash" | "upi_direct" | "bank_transfer" | "card" | "other">("bank_transfer");
  const [expDate, setExpDate] = useState(now.toISOString().slice(0, 10));

  const loadData = async () => {
    if (!isLive || !gymId) return;
    try {
      const s = await fetchMonthlyRevenueProfitSummary(gymId, year, month);
      setSummary(s);
      const start = `${year}-${String(month).padStart(2, "0")}-01`;
      const end = new Date(year, month, 0).toISOString().slice(0, 10);
      const [expRows, tmplRows, sixRows] = await Promise.all([
        fetchGymExpenses(gymId, start, end),
        fetchRecurringTemplates(gymId),
        fetchSixMonthSeries(gymId, year, month),
      ]);
      setExpenses(expRows);
      setTemplates(tmplRows);
      setSeries(sixRows);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gymId, isLive, year, month]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expName.trim() || !expAmount) return;
    try {
      await createGymExpense({
        gymId,
        expenseName: expName.trim(),
        category: expCategory.trim() || "General",
        classification: expClass,
        amountPaise: Math.round(Number(expAmount) * 100),
        paymentDate: expDate,
        paymentMethod: expMethod,
        idempotencyKey: `exp-${gymId}-${crypto.randomUUID()}`,
      });
      setExpName("");
      setExpAmount("");
      setShowAddExpense(false);
      setFeedback("Expense recorded.");
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to record expense");
    }
  };

  const handleAddTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expName.trim() || !expAmount) return;
    try {
      await createRecurringTemplate({
        gymId,
        expenseName: expName.trim(),
        category: expCategory.trim() || "Rent",
        classification: expClass,
        defaultAmountPaise: Math.round(Number(expAmount) * 100),
        paymentMethod: expMethod,
      });
      setExpName("");
      setExpAmount("");
      setShowAddTemplate(false);
      setFeedback("Recurring template saved.");
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to save template");
    }
  };

  const handleConfirmTemplate = async (tmpl: RecurringExpenseTemplate) => {
    try {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-01`;
      await createGymExpense({
        gymId,
        expenseName: tmpl.expense_name,
        category: tmpl.category,
        classification: tmpl.classification,
        amountPaise: tmpl.default_amount_paise,
        paymentDate: dateStr,
        paymentMethod: tmpl.payment_method,
        recurringTemplateId: tmpl.id,
        idempotencyKey: `rec-${tmpl.id}-${year}-${month}`,
      });
      setFeedback(`Confirmed recurring expense: ${tmpl.expense_name}`);
      await loadData();
    } catch (err) {
      setFeedback(
        err instanceof Error && err.message.includes("duplicate")
          ? "Already confirmed for this month."
          : err instanceof Error
            ? err.message
            : "Failed to confirm recurring expense",
      );
    }
  };

  const handleCancelExpense = async (id: string) => {
    const reason = window.prompt("Reason for cancelling this expense:");
    if (!reason || !reason.trim()) return;
    try {
      await cancelGymExpense(gymId, id, reason.trim());
      setFeedback("Expense cancelled.");
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to cancel expense");
    }
  };

  const handleExportCsv = () => {
    if (!summary) return;
    const rows = [
      ["Metric", "Amount (INR)"],
      ["Net Membership Collections", (summary.net_membership_collections_paise / 100).toFixed(2)],
      ["Net PT Collections", (summary.net_pt_collections_paise / 100).toFixed(2)],
      ["Total Net Collections", (summary.total_net_collections_paise / 100).toFixed(2)],
      ["Fixed Expenses Paid", (summary.fixed_expenses_paid_paise / 100).toFixed(2)],
      ["Variable Expenses Paid", (summary.variable_expenses_paid_paise / 100).toFixed(2)],
      ["Trainer Commission Payouts", (summary.commission_payouts_paise / 100).toFixed(2)],
      ["Total Expenses Paid", (summary.total_expenses_paid_paise / 100).toFixed(2)],
      ["Cash Operating Surplus", (summary.cash_operating_surplus_paise / 100).toFixed(2)],
      ["Outstanding Commission Liability", (summary.outstanding_commission_liability_paise / 100).toFixed(2)],
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `revenue-profit-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
  };

  const maxBar = Math.max(
    1,
    ...series.flatMap((s) => [s.net_collections_paise, s.total_expenses_paise]),
  );

  return (
    <div className="space-y-6 rounded-2xl border border-[#232A24] bg-[#171C18] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[#C6FF38]" />
          <div>
            <h2 className="text-lg font-bold text-[#F4F6F1]">
              Revenue & Cash Operating Surplus
            </h2>
            <p className="text-xs text-[#818B82]">
              Cash-basis operating surplus (not formal accounting profit). Commission payouts are pulled automatically.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1]"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {new Date(2026, m - 1, 1).toLocaleString("en-IN", { month: "short" })}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1]"
          >
            {[2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-1.5 text-xs text-[#F4F6F1]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#C6FF38]/40 bg-[#C6FF38]/10 px-4 py-2 text-xs text-[#F4F6F1]">
          {feedback}
        </div>
      )}

      {summary && summary.expenses_count === 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          Incomplete expense data: No gym expenses have been recorded or confirmed for this month yet.
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-4">
          <p className="text-xs text-[#818B82]">Total Net Collections</p>
          <p className="mt-1 text-xl font-bold text-[#F4F6F1]">
            {formatINR(summary?.total_net_collections_paise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-[#818B82]">
            Mem {formatINR(summary?.net_membership_collections_paise ?? 0)} · PT{" "}
            {formatINR(summary?.net_pt_collections_paise ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-4">
          <p className="text-xs text-[#818B82]">Total Expenses Paid</p>
          <p className="mt-1 text-xl font-bold text-[#F4F6F1]">
            {formatINR(summary?.total_expenses_paid_paise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-[#818B82]">
            Fixed {formatINR(summary?.fixed_expenses_paid_paise ?? 0)} · Var{" "}
            {formatINR(summary?.variable_expenses_paid_paise ?? 0)} · Comm{" "}
            {formatINR(summary?.commission_payouts_paise ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-4">
          <p className="text-xs text-[#818B82]">Cash Operating Surplus</p>
          <p
            className={`mt-1 text-xl font-bold ${
              (summary?.cash_operating_surplus_paise ?? 0) >= 0
                ? "text-[#C6FF38]"
                : "text-rose-400"
            }`}
          >
            {formatINR(summary?.cash_operating_surplus_paise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-[#818B82]">
            Margin:{" "}
            {summary?.surplus_margin_pct !== null && summary?.surplus_margin_pct !== undefined
              ? `${summary.surplus_margin_pct}%`
              : "N/A"}
          </p>
        </div>
        <div className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-4">
          <p className="text-xs text-[#818B82]">Unpaid Commission Reserve</p>
          <p className="mt-1 text-xl font-bold text-amber-400">
            {formatINR(summary?.outstanding_commission_liability_paise ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-[#818B82]">
            Earned this period: {formatINR(summary?.commission_earned_period_paise ?? 0)}
          </p>
        </div>
      </div>

      {/* 6-Month Comparison */}
      {series.length > 0 && (
        <div className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-4 space-y-3">
          <p className="text-xs font-semibold text-[#F4F6F1]">
            6-Month Collections vs Expenses
          </p>
          <div className="grid grid-cols-6 gap-2 items-end h-28">
            {series.map((pt) => (
              <div key={pt.label} className="flex flex-col items-center gap-1 h-full justify-end">
                <div className="flex items-end gap-1 w-full justify-center h-20">
                  <div
                    className="w-2.5 rounded-t bg-[#C6FF38]"
                    style={{
                      height: `${Math.max(4, Math.round((pt.net_collections_paise / maxBar) * 100))}%`,
                    }}
                    title={`Collections: ${formatINR(pt.net_collections_paise)}`}
                  />
                  <div
                    className="w-2.5 rounded-t bg-rose-400/80"
                    style={{
                      height: `${Math.max(4, Math.round((pt.total_expenses_paise / maxBar) * 100))}%`,
                    }}
                    title={`Expenses: ${formatINR(pt.total_expenses_paise)}`}
                  />
                </div>
                <span className="text-[10px] text-[#818B82]">{pt.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions & Expenses List */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setShowAddExpense((v) => !v);
            setShowAddTemplate(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C6FF38] px-3 py-1.5 text-xs font-semibold text-[#090B0A]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Expense
        </button>
        <button
          type="button"
          onClick={() => {
            setShowAddTemplate((v) => !v);
            setShowAddExpense(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-1.5 text-xs text-[#F4F6F1]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          New Recurring Template
        </button>
      </div>

      {(showAddExpense || showAddTemplate) && (
        <form
          onSubmit={showAddExpense ? handleAddExpense : handleAddTemplate}
          className="grid grid-cols-1 gap-2 rounded-xl border border-[#2A332B] bg-[#0F1310] p-4 sm:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="Expense name"
            value={expName}
            onChange={(e) => setExpName(e.target.value)}
            className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1] sm:col-span-2"
          />
          <input
            type="text"
            placeholder="Category"
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value)}
            className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
          />
          <select
            value={expClass}
            onChange={(e) => setExpClass(e.target.value as "fixed" | "variable")}
            className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
          >
            <option value="fixed">Fixed</option>
            <option value="variable">Variable</option>
          </select>
          <input
            type="number"
            required
            min={1}
            placeholder="Amount (INR)"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
          />
          {showAddExpense && (
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            />
          )}
          <select
            value={expMethod}
            onChange={(e) =>
              setExpMethod(
                e.target.value as "cash" | "upi_direct" | "bank_transfer" | "card" | "other",
              )
            }
            className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
          >
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cash">Cash</option>
            <option value="upi_direct">Direct UPI</option>
            <option value="card">Card</option>
            <option value="other">Other</option>
          </select>
          <button
            type="submit"
            className="rounded-lg bg-[#C6FF38] px-3 py-2 text-xs font-semibold text-[#090B0A]"
          >
            {showAddExpense ? "Save Expense" : "Save Template"}
          </button>
        </form>
      )}

      {/* Recurring Templates */}
      {templates.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#F4F6F1]">
            Recurring Monthly Templates (Confirm to record for this month)
          </p>
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleConfirmTemplate(t)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
              >
                <span>{t.expense_name}</span>
                <span className="text-[#C6FF38]">{formatINR(t.default_amount_paise)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Expenses Table */}
      {expenses.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#232A24] text-[#818B82]">
              <tr>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Expense</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Amount</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232A24]">
              {expenses.map((ex) => (
                <tr key={ex.id} className="text-[#F4F6F1]">
                  <td className="py-2 pr-4">{ex.payment_date}</td>
                  <td className="py-2 pr-4">
                    {ex.expense_name} <span className="text-[#818B82]">({ex.category})</span>
                  </td>
                  <td className="py-2 pr-4 capitalize">{ex.classification}</td>
                  <td className="py-2 pr-4 font-semibold">{formatINR(ex.amount_paise)}</td>
                  <td className="py-2">
                    {ex.status === "confirmed" ? (
                      <button
                        type="button"
                        onClick={() => handleCancelExpense(ex.id)}
                        className="inline-flex items-center gap-1 text-rose-400 hover:underline"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    ) : (
                      <span className="text-[#818B82]">Cancelled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
