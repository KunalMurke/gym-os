-- Enable admin_delete_gym to export full v2 backup and delete gyms with PT/commission/expense records
CREATE OR REPLACE FUNCTION public.prevent_gym_delete_with_pt_records()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_setting('app.is_deleting', true) = 'true' THEN
    RETURN OLD;
  END IF;

  IF EXISTS (SELECT 1 FROM public.pt_agreements WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.pt_commissions WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.trainer_commission_payouts WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.gym_expenses WHERE gym_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete gym directly with PT, commission, or expense records; use admin_delete_gym';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_gym(p_gym_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_backup jsonb;
BEGIN
  IF NOT COALESCE(public.is_platform_admin(), false) THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required' USING ERRCODE = '42501';
  END IF;

  v_backup := public.admin_export_gym_backup(p_gym_id);

  PERFORM set_config('app.is_deleting', 'true', true);

  DELETE FROM public.payments WHERE gym_id = p_gym_id;
  DELETE FROM public.payment_obligations WHERE gym_id = p_gym_id;
  DELETE FROM public.memberships WHERE gym_id = p_gym_id;
  DELETE FROM public.members WHERE gym_id = p_gym_id;
  DELETE FROM public.gyms WHERE id = p_gym_id;

  RETURN v_backup;
END;
$$;
