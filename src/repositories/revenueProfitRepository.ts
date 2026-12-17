import { supabase } from "@/lib/supabase";

export interface MonthlyRevenueProfitSummary {
  period_start: string;
  period_end: string;
  net_membership_collections_paise: number;
  net_pt_collections_paise: number;
  total_net_collections_paise: number;
  fixed_expenses_paid_paise: number;
  variable_expenses_paid_paise: number;
  commission_payouts_paise: number;
  total_expenses_paid_paise: number;
  cash_operating_surplus_paise: number;
  surplus_margin_pct: number | null;
  commission_earned_period_paise: number;
  outstanding_commission_liability_paise: number;
  expenses_count: number;
}

export interface SixMonthSeriesPoint {
  year: number;
  month: number;
  label: string;
  net_collections_paise: number;
  total_expenses_paise: number;
  cash_surplus_paise: number;
}

export interface GymExpense {
  id: string;
  gym_id: string;
  expense_name: string;
  category: string;
  classification: "fixed" | "variable";
  amount_paise: number;
  payment_date: string;
  payment_method: "cash" | "upi_direct" | "bank_transfer" | "card" | "other";
  reference_code: string | null;
  notes: string | null;
  status: "confirmed" | "cancelled";
  recurring_template_id: string | null;
  cancellation_reason: string | null;
  created_at: string;
}

export interface RecurringExpenseTemplate {
  id: string;
  gym_id: string;
  expense_name: string;
  category: string;
  classification: "fixed" | "variable";
  default_amount_paise: number;
  payment_method: "cash" | "upi_direct" | "bank_transfer" | "card" | "other";
  notes: string | null;
  is_active: boolean;
}

export async function fetchMonthlyRevenueProfitSummary(
  gymId: string,
  year: number,
  month: number,
): Promise<MonthlyRevenueProfitSummary | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_monthly_revenue_profit_summary", {
    p_gym_id: gymId,
    p_year: year,
    p_month: month,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as MonthlyRevenueProfitSummary) ?? null;
}

export async function fetchSixMonthSeries(
  gymId: string,
  endYear: number,
  endMonth: number,
): Promise<SixMonthSeriesPoint[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("get_six_month_revenue_profit_series", {
    p_gym_id: gymId,
    p_end_year: endYear,
    p_end_month: endMonth,
  });
  if (error) throw error;
  return (data ?? []) as SixMonthSeriesPoint[];
}

export async function fetchGymExpenses(
  gymId: string,
  startDate: string,
  endDate: string,
): Promise<GymExpense[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("gym_expenses")
    .select("*")
    .eq("gym_id", gymId)
    .gte("payment_date", startDate)
    .lte("payment_date", endDate)
    .order("payment_date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as GymExpense[];
}

export async function createGymExpense(params: {
  gymId: string;
  expenseName: string;
  category: string;
  classification: "fixed" | "variable";
  amountPaise: number;
  paymentDate: string;
  paymentMethod: "cash" | "upi_direct" | "bank_transfer" | "card" | "other";
  referenceCode?: string;
  notes?: string;
  recurringTemplateId?: string;
  idempotencyKey: string;
}): Promise<GymExpense> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("gym_expenses")
    .insert({
      gym_id: params.gymId,
      expense_name: params.expenseName,
      category: params.category,
      classification: params.classification,
      amount_paise: params.amountPaise,
      payment_date: params.paymentDate,
      payment_method: params.paymentMethod,
      reference_code: params.referenceCode ?? null,
      notes: params.notes ?? null,
      recurring_template_id: params.recurringTemplateId ?? null,
      idempotency_key: params.idempotencyKey,
      status: "confirmed",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as GymExpense;
}

export async function cancelGymExpense(
  gymId: string,
  expenseId: string,
  reason: string,
): Promise<void> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { error } = await supabase
    .from("gym_expenses")
    .update({
      status: "cancelled",
      cancellation_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", expenseId)
    .eq("gym_id", gymId);
  if (error) throw error;
}

export async function fetchRecurringTemplates(
  gymId: string,
): Promise<RecurringExpenseTemplate[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("recurring_expense_templates")
    .select("*")
    .eq("gym_id", gymId)
    .eq("is_active", true)
    .order("expense_name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as RecurringExpenseTemplate[];
}

export async function createRecurringTemplate(params: {
  gymId: string;
  expenseName: string;
  category: string;
  classification: "fixed" | "variable";
  defaultAmountPaise: number;
  paymentMethod: "cash" | "upi_direct" | "bank_transfer" | "card" | "other";
}): Promise<RecurringExpenseTemplate> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("recurring_expense_templates")
    .insert({
      gym_id: params.gymId,
      expense_name: params.expenseName,
      category: params.category,
      classification: params.classification,
      default_amount_paise: params.defaultAmountPaise,
      payment_method: params.paymentMethod,
      is_active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RecurringExpenseTemplate;
}
