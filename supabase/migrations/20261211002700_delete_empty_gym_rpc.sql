-- Safe Super Admin deletion of empty/onboarding gyms only
-- Preserves all gyms with members or financial history (payments/obligations/memberships).

CREATE OR REPLACE FUNCTION public.delete_empty_gym(p_gym_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT COALESCE(public.is_platform_admin(), false) THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE gym_id = p_gym_id)
     OR EXISTS (SELECT 1 FROM public.payment_obligations WHERE gym_id = p_gym_id)
     OR EXISTS (SELECT 1 FROM public.memberships WHERE gym_id = p_gym_id)
     OR EXISTS (SELECT 1 FROM public.members WHERE gym_id = p_gym_id) THEN
    RAISE EXCEPTION 'Cannot delete a gym with members or financial history. Suspend it instead.'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.gyms WHERE id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_empty_gym(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_empty_gym(uuid) TO authenticated;
