-- Super Admin gym restoration RPC from a JSON backup downloaded by admin_delete_gym

CREATE OR REPLACE FUNCTION public.admin_restore_gym(p_backup jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym jsonb := p_backup->'gym';
BEGIN
  IF NOT COALESCE(public.is_platform_admin(), false) THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required' USING ERRCODE = '42501';
  END IF;

  IF v_gym IS NULL OR (v_gym->>'id') IS NULL THEN
    RAISE EXCEPTION 'Invalid backup file: missing gym record' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.gyms
  SELECT * FROM pg_catalog.jsonb_populate_record(NULL::public.gyms, v_gym)
  ON CONFLICT (id) DO NOTHING;

  IF (p_backup->'settings') IS NOT NULL AND pg_catalog.jsonb_typeof(p_backup->'settings') = 'object' THEN
    INSERT INTO public.gym_settings
    SELECT * FROM pg_catalog.jsonb_populate_record(NULL::public.gym_settings, p_backup->'settings')
    ON CONFLICT (gym_id) DO NOTHING;
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'plans') = 'array' THEN
    INSERT INTO public.membership_plans
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.membership_plans, p_backup->'plans')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'members') = 'array' THEN
    INSERT INTO public.members
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.members, p_backup->'members')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'memberships') = 'array' THEN
    INSERT INTO public.memberships
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.memberships, p_backup->'memberships')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'obligations') = 'array' THEN
    INSERT INTO public.payment_obligations
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.payment_obligations, p_backup->'obligations')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF pg_catalog.jsonb_typeof(p_backup->'payments') = 'array' THEN
    INSERT INTO public.payments
    SELECT * FROM pg_catalog.jsonb_populate_recordset(NULL::public.payments, p_backup->'payments')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN v_gym;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_restore_gym(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_restore_gym(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
