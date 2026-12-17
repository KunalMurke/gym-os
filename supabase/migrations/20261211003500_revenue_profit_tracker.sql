-- Task 4: Revenue & Profit Tracker
-- Persistent gym expenses, recurring expense templates, Owner-only RLS, and server-side monthly aggregation RPCs.

CREATE TABLE IF NOT EXISTS public.recurring_expense_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  expense_name text NOT NULL,
  category text NOT NULL,
  classification text NOT NULL CHECK (classification IN ('fixed', 'variable')),
  default_amount_paise integer NOT NULL CHECK (default_amount_paise >= 0),
  payment_method text NOT NULL DEFAULT 'bank_transfer' CHECK (payment_method IN ('cash', 'upi_direct', 'bank_transfer', 'card', 'other')),
  notes text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recurring_expense_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can manage recurring expense templates"
  ON public.recurring_expense_templates FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'view_financials'))
  WITH CHECK (public.has_gym_permission(gym_id, 'view_financials'));

GRANT SELECT, INSERT, UPDATE ON TABLE public.recurring_expense_templates TO authenticated;

CREATE TABLE IF NOT EXISTS public.gym_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  expense_name text NOT NULL,
  category text NOT NULL,
  classification text NOT NULL CHECK (classification IN ('fixed', 'variable')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'upi_direct', 'bank_transfer', 'card', 'other')),
  reference_code text NULL,
  notes text NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  recurring_template_id uuid NULL REFERENCES public.recurring_expense_templates(id) ON DELETE SET NULL,
  idempotency_key text NULL,
  cancellation_reason text NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_gym_expenses_idempotency
  ON public.gym_expenses(gym_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_gym_expenses_gym_date
  ON public.gym_expenses(gym_id, payment_date DESC);

ALTER TABLE public.gym_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can manage gym expenses"
  ON public.gym_expenses FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'view_financials'))
  WITH CHECK (public.has_gym_permission(gym_id, 'view_financials'));

GRANT SELECT, INSERT, UPDATE ON TABLE public.gym_expenses TO authenticated;

-- Extend destructive gym deletion guard to also protect expense records
CREATE OR REPLACE FUNCTION public.prevent_gym_delete_with_pt_records()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.pt_agreements WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.pt_commissions WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.trainer_commission_payouts WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.gym_expenses WHERE gym_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete gym with PT, commission, or expense records until full backup/restore is enabled';
  END IF;
  RETURN OLD;
END;
$$;

-- Server-side monthly Revenue & Profit aggregation RPC (Owner-only)
CREATE OR REPLACE FUNCTION public.get_monthly_revenue_profit_summary(
  p_gym_id uuid,
  p_year integer,
  p_month integer
)
RETURNS TABLE (
  period_start date,
  period_end date,
  net_membership_collections_paise bigint,
  net_pt_collections_paise bigint,
  total_net_collections_paise bigint,
  fixed_expenses_paid_paise bigint,
  variable_expenses_paid_paise bigint,
  commission_payouts_paise bigint,
  total_expenses_paid_paise bigint,
  cash_operating_surplus_paise bigint,
  surplus_margin_pct numeric(6,2),
  commission_earned_period_paise bigint,
  outstanding_commission_liability_paise bigint,
  expenses_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tz text;
  v_start date;
  v_end date;
  v_today date;
  v_mem_coll bigint := 0;
  v_pt_coll bigint := 0;
  v_total_coll bigint := 0;
  v_fixed bigint := 0;
  v_var bigint := 0;
  v_payouts bigint := 0;
  v_total_exp bigint := 0;
  v_surplus bigint := 0;
  v_margin numeric(6,2) := NULL;
  v_comm_earned bigint := 0;
  v_comm_total_earned bigint := 0;
  v_comm_total_paid bigint := 0;
  v_exp_count bigint := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.has_gym_permission(p_gym_id, 'view_financials'), false) THEN
    RAISE EXCEPTION 'Not authorized to view gym financial summary';
  END IF;

  SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_tz
  FROM public.gyms WHERE id = p_gym_id;

  v_today := (now() AT TIME ZONE COALESCE(v_tz, 'Asia/Kolkata'))::date;
  v_start := make_date(p_year, p_month, 1);
  v_end := (v_start + interval '1 month - 1 day')::date;
  IF v_end > v_today AND v_start <= v_today THEN
    v_end := v_today;
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN COALESCE(po.obligation_type, 'membership') = 'membership'
      THEN CASE WHEN p.entry_type = 'payment' THEN p.amount_paise ELSE -p.amount_paise END
      ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN po.obligation_type = 'pt'
      THEN CASE WHEN p.entry_type = 'payment' THEN p.amount_paise ELSE -p.amount_paise END
      ELSE 0 END), 0)
  INTO v_mem_coll, v_pt_coll
  FROM public.payments p
  LEFT JOIN public.payment_obligations po ON po.id = p.obligation_id AND po.gym_id = p.gym_id
  WHERE p.gym_id = p_gym_id
    AND p.payment_date >= v_start
    AND p.payment_date <= v_end;

  v_total_coll := v_mem_coll + v_pt_coll;

  SELECT
    COALESCE(SUM(CASE WHEN classification = 'fixed' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN classification = 'variable' THEN amount_paise ELSE 0 END), 0),
    COUNT(*)
  INTO v_fixed, v_var, v_exp_count
  FROM public.gym_expenses
  WHERE gym_id = p_gym_id
    AND status = 'confirmed'
    AND payment_date >= v_start
    AND payment_date <= v_end;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_payouts
  FROM public.trainer_commission_payouts
  WHERE gym_id = p_gym_id
    AND status = 'paid'
    AND payout_date >= v_start
    AND payout_date <= v_end;

  v_total_exp := v_fixed + v_var + v_payouts;
  v_surplus := v_total_coll - v_total_exp;

  IF v_total_coll > 0 THEN
    v_margin := ROUND((v_surplus::numeric * 100.0) / v_total_coll::numeric, 2);
  END IF;

  SELECT COALESCE(SUM(commission_amount_paise), 0) INTO v_comm_earned
  FROM public.pt_commissions
  WHERE gym_id = p_gym_id
    AND (created_at AT TIME ZONE COALESCE(v_tz, 'Asia/Kolkata'))::date >= v_start
    AND (created_at AT TIME ZONE COALESCE(v_tz, 'Asia/Kolkata'))::date <= v_end;

  SELECT COALESCE(SUM(commission_amount_paise), 0) INTO v_comm_total_earned
  FROM public.pt_commissions
  WHERE gym_id = p_gym_id
    AND (created_at AT TIME ZONE COALESCE(v_tz, 'Asia/Kolkata'))::date <= v_end;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_comm_total_paid
  FROM public.trainer_commission_payouts
  WHERE gym_id = p_gym_id
    AND status = 'paid'
    AND payout_date <= v_end;

  RETURN QUERY SELECT
    v_start,
    v_end,
    v_mem_coll,
    v_pt_coll,
    v_total_coll,
    v_fixed,
    v_var,
    v_payouts,
    v_total_exp,
    v_surplus,
    v_margin,
    v_comm_earned,
    (v_comm_total_earned - v_comm_total_paid),
    v_exp_count;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_revenue_profit_summary(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_monthly_revenue_profit_summary(uuid, integer, integer) TO authenticated;

-- 6-Month comparison series RPC
CREATE OR REPLACE FUNCTION public.get_six_month_revenue_profit_series(
  p_gym_id uuid,
  p_end_year integer,
  p_end_month integer
)
RETURNS TABLE (
  year integer,
  month integer,
  label text,
  net_collections_paise bigint,
  total_expenses_paise bigint,
  cash_surplus_paise bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_i integer;
  v_dt date;
  v_y integer;
  v_m integer;
  v_row record;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.has_gym_permission(p_gym_id, 'view_financials'), false) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  FOR v_i IN REVERSE 5..0 LOOP
    v_dt := (make_date(p_end_year, p_end_month, 1) - (v_i || ' months')::interval)::date;
    v_y := EXTRACT(YEAR FROM v_dt)::integer;
    v_m := EXTRACT(MONTH FROM v_dt)::integer;

    SELECT * INTO v_row
    FROM public.get_monthly_revenue_profit_summary(p_gym_id, v_y, v_m)
    LIMIT 1;

    RETURN QUERY SELECT
      v_y,
      v_m,
      to_char(v_dt, 'Mon YY'),
      v_row.total_net_collections_paise,
      v_row.total_expenses_paid_paise,
      v_row.cash_operating_surplus_paise;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.get_six_month_revenue_profit_series(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_six_month_revenue_profit_series(uuid, integer, integer) TO authenticated;
