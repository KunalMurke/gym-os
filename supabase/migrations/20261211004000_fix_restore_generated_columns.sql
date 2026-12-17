-- Fix admin_restore_gym: exclude GENERATED ALWAYS column balance_paise from payment_obligations INSERT
CREATE OR REPLACE FUNCTION public.admin_restore_gym(p_backup jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym jsonb := p_backup->'gym';
  v_gym_id uuid;
  v_slug text;
BEGIN
  IF NOT COALESCE(public.is_platform_admin(), false) THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required' USING ERRCODE = '42501';
  END IF;

  IF v_gym IS NULL OR (v_gym->>'id') IS NULL OR (v_gym->>'slug') IS NULL THEN
    RAISE EXCEPTION 'Invalid backup file: missing gym id or slug' USING ERRCODE = '22023';
  END IF;

  v_gym_id := (v_gym->>'id')::uuid;
  v_slug := v_gym->>'slug';

  IF EXISTS (SELECT 1 FROM public.gyms WHERE id = v_gym_id OR slug = v_slug) THEN
    RAISE EXCEPTION 'Restore conflict: a gym with id % or slug % already exists', v_gym_id, v_slug
      USING ERRCODE = '23505';
  END IF;

  PERFORM set_config('app.is_restoring', 'true', true);

  INSERT INTO public.gyms
  SELECT * FROM pg_catalog.jsonb_populate_record(NULL::public.gyms, v_gym);

  IF (p_backup->'settings') IS NOT NULL AND pg_catalog.jsonb_typeof(p_backup->'settings') = 'object' THEN
    DELETE FROM public.gym_settings WHERE gym_id = v_gym_id;
    INSERT INTO public.gym_settings
    SELECT * FROM pg_catalog.jsonb_populate_record(NULL::public.gym_settings, p_backup->'settings');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'gym_users') = 'array' THEN
    INSERT INTO public.gym_users
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.gym_users, p_backup->'gym_users');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'plans') = 'array' THEN
    INSERT INTO public.membership_plans
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.membership_plans, p_backup->'plans');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'members') = 'array' THEN
    INSERT INTO public.members
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.members, p_backup->'members');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'memberships') = 'array' THEN
    INSERT INTO public.memberships
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.memberships, p_backup->'memberships');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'pt_packages') = 'array' THEN
    INSERT INTO public.pt_packages
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.pt_packages, p_backup->'pt_packages');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'pt_agreements') = 'array' THEN
    INSERT INTO public.pt_agreements
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.pt_agreements, p_backup->'pt_agreements');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'obligations') = 'array' THEN
    INSERT INTO public.payment_obligations (
      id, gym_id, member_id, membership_id, obligation_type, pt_agreement_id,
      total_due_paise, amount_paid_paise, due_date, status, created_at, updated_at
    )
    SELECT
      id, gym_id, member_id, membership_id, obligation_type, pt_agreement_id,
      total_due_paise, amount_paid_paise, due_date, status, created_at, updated_at
    FROM pg_catalog.jsonb_populate_recordset(NULL::public.payment_obligations, p_backup->'obligations');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'payments') = 'array' THEN
    INSERT INTO public.payments
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.payments, p_backup->'payments');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'trainer_assignments') = 'array' THEN
    INSERT INTO public.trainer_assignments
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.trainer_assignments, p_backup->'trainer_assignments');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'pt_sessions') = 'array' THEN
    INSERT INTO public.pt_sessions
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.pt_sessions, p_backup->'pt_sessions');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'trainer_commission_rates') = 'array' THEN
    INSERT INTO public.trainer_commission_rates
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.trainer_commission_rates, p_backup->'trainer_commission_rates');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'pt_commissions') = 'array' THEN
    INSERT INTO public.pt_commissions
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.pt_commissions, p_backup->'pt_commissions');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'trainer_commission_payouts') = 'array' THEN
    INSERT INTO public.trainer_commission_payouts
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.trainer_commission_payouts, p_backup->'trainer_commission_payouts');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'workout_plans') = 'array' THEN
    INSERT INTO public.workout_plans
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.workout_plans, p_backup->'workout_plans');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'diet_plans') = 'array' THEN
    INSERT INTO public.diet_plans
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.diet_plans, p_backup->'diet_plans');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'member_progress_entries') = 'array' THEN
    INSERT INTO public.member_progress_entries
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.member_progress_entries, p_backup->'member_progress_entries');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'recurring_expense_templates') = 'array' THEN
    INSERT INTO public.recurring_expense_templates
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.recurring_expense_templates, p_backup->'recurring_expense_templates');
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'gym_expenses') = 'array' THEN
    INSERT INTO public.gym_expenses
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.gym_expenses, p_backup->'gym_expenses');
  END IF;

  RETURN v_gym;
END;
$$;
