-- Super Admin gym deletion RPC (deletes child tables in dependency order to respect triggers)
-- Intended to be called ONLY after an automatic backup is downloaded in SuperAdminPage.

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

  SELECT jsonb_build_object(
    'gym', (SELECT to_jsonb(g) FROM public.gyms g WHERE g.id = p_gym_id),
    'settings', (SELECT to_jsonb(s) FROM public.gym_settings s WHERE s.gym_id = p_gym_id),
    'plans', (SELECT COALESCE(jsonb_agg(p), '[]'::jsonb) FROM public.membership_plans p WHERE p.gym_id = p_gym_id),
    'members', (SELECT COALESCE(jsonb_agg(m), '[]'::jsonb) FROM public.members m WHERE m.gym_id = p_gym_id),
    'memberships', (SELECT COALESCE(jsonb_agg(ms), '[]'::jsonb) FROM public.memberships ms WHERE ms.gym_id = p_gym_id),
    'obligations', (SELECT COALESCE(jsonb_agg(o), '[]'::jsonb) FROM public.payment_obligations o WHERE o.gym_id = p_gym_id),
    'payments', (SELECT COALESCE(jsonb_agg(py), '[]'::jsonb) FROM public.payments py WHERE py.gym_id = p_gym_id)
  ) INTO v_backup;

  IF (v_backup->'gym') IS NULL THEN
    RAISE EXCEPTION 'Gym not found' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.payments WHERE gym_id = p_gym_id;
  DELETE FROM public.payment_obligations WHERE gym_id = p_gym_id;
  DELETE FROM public.memberships WHERE gym_id = p_gym_id;
  DELETE FROM public.members WHERE gym_id = p_gym_id;
  DELETE FROM public.gyms WHERE id = p_gym_id;

  RETURN v_backup;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_gym(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_gym(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
