-- Scope Manager direct SELECT access on payments and payment_obligations
-- Drops the actual permissive policies (payments_select_authorized, payment_obligations_select_authorized).
-- Restricts unrestricted raw financial table SELECT to Owners and approved Super Admin support access.
-- Provides member-specific collectible obligation lookup via get_member_collectible_obligations RPC.

DROP POLICY IF EXISTS "payments_select_authorized" ON public.payments;
DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
DROP POLICY IF EXISTS "payments_select_scoped" ON public.payments;

CREATE POLICY "payments_select_scoped"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    public.is_gym_owner(gym_id)
    OR COALESCE(public.has_active_support_access(gym_id), false)
    OR (
      COALESCE(public.has_gym_permission(gym_id, 'record_payments'), false)
      AND recorded_by_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "payment_obligations_select_authorized" ON public.payment_obligations;
DROP POLICY IF EXISTS "payment_obligations_select_policy" ON public.payment_obligations;
DROP POLICY IF EXISTS "payment_obligations_select_scoped" ON public.payment_obligations;

CREATE POLICY "payment_obligations_select_scoped"
  ON public.payment_obligations
  FOR SELECT
  TO authenticated
  USING (
    public.is_gym_owner(gym_id)
    OR COALESCE(public.has_active_support_access(gym_id), false)
  );

-- Member-specific collectible obligations RPC for Managers with record_payments
CREATE OR REPLACE FUNCTION public.get_member_collectible_obligations(
  p_gym_id uuid,
  p_member_id uuid
)
RETURNS TABLE (
  obligation_id uuid,
  membership_id uuid,
  balance_paise integer,
  due_date date,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_gym_status text;
  v_has_support boolean := false;
  v_allowed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT g.status INTO v_gym_status FROM public.gyms g WHERE g.id = p_gym_id;
  IF v_gym_status IS NULL THEN
    RAISE EXCEPTION 'Gym not found' USING ERRCODE = 'P0002';
  END IF;

  v_has_support := COALESCE(public.has_active_support_access(p_gym_id), false);
  IF v_gym_status = 'suspended' AND NOT v_has_support THEN
    RAISE EXCEPTION 'Gym is suspended' USING ERRCODE = '42501';
  END IF;

  v_allowed :=
    v_has_support
    OR COALESCE(public.is_gym_owner(p_gym_id), false)
    OR (
      EXISTS (
        SELECT 1
        FROM public.gym_users gu
        WHERE gu.gym_id = p_gym_id
          AND gu.auth_user_id = v_uid
          AND gu.is_active = true
          AND gu.invitation_status = 'accepted'
          AND gu.role = 'manager'
      )
      AND COALESCE(public.has_gym_permission(p_gym_id, 'record_payments'), false)
    );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT po.id, po.membership_id, po.balance_paise, po.due_date, po.status
  FROM public.payment_obligations po
  WHERE po.gym_id = p_gym_id
    AND po.member_id = p_member_id
    AND po.status IN ('pending', 'partial', 'overdue');
END;
$$;

REVOKE ALL ON FUNCTION public.get_member_collectible_obligations(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_member_collectible_obligations(uuid, uuid) TO authenticated;
