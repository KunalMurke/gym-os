-- Hardened SECURITY DEFINER for get_dashboard_metrics(uuid)
-- Enforces SET search_path = '', invitation_status = 'accepted', valid roles,
-- owner/support-only financial aggregates, COALESCE(helper, false), and revokes PUBLIC/anon.

CREATE OR REPLACE FUNCTION public.get_dashboard_metrics(p_gym_id uuid)
RETURNS TABLE (
  net_collections_month_paise bigint,
  active_members_count bigint,
  known_outstanding_paise bigint,
  expiring_week_count bigint,
  unverified_count bigint,
  total_members_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_gym_tz text;
  v_gym_status text;
  v_today date;
  v_month_start date;
  v_month_end date;
  v_role text;
  v_can_view_financials boolean := false;
  v_is_trainer boolean := false;
  v_has_support boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(g.timezone, 'Asia/Kolkata'), g.status
  INTO v_gym_tz, v_gym_status
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  IF v_gym_status IS NULL THEN
    RAISE EXCEPTION 'Gym not found' USING ERRCODE = 'P0002';
  END IF;

  v_has_support := COALESCE(public.has_active_support_access(p_gym_id), false);

  IF v_gym_status = 'suspended' AND NOT v_has_support THEN
    RAISE EXCEPTION 'Gym is suspended' USING ERRCODE = '42501';
  END IF;

  SELECT gu.role
  INTO v_role
  FROM public.gym_users gu
  WHERE gu.gym_id = p_gym_id
    AND gu.auth_user_id = v_uid
    AND gu.is_active = true
    AND gu.invitation_status = 'accepted'
    AND gu.role IN ('owner', 'manager', 'trainer')
  LIMIT 1;

  IF v_role IS NULL AND NOT v_has_support THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  v_is_trainer := (v_role = 'trainer') AND NOT v_has_support;
  v_can_view_financials := v_has_support OR (v_role = 'owner');

  v_today := (pg_catalog.now() AT TIME ZONE v_gym_tz)::date;
  v_month_start := pg_catalog.date_trunc('month', v_today)::date;
  v_month_end := (pg_catalog.date_trunc('month', v_today) + interval '1 month - 1 day')::date;

  RETURN QUERY
  WITH scoped_members AS (
    SELECT m.id, m.record_verification_status
    FROM public.members m
    WHERE m.gym_id = p_gym_id
      AND m.is_archived = false
      AND (
        NOT v_is_trainer
        OR EXISTS (
          SELECT 1
          FROM public.trainer_assignments ta
          WHERE ta.gym_id = p_gym_id
            AND ta.member_id = m.id
            AND ta.trainer_user_id = v_uid
        )
      )
  ),
  month_collections AS (
    SELECT CASE
      WHEN v_can_view_financials THEN
        COALESCE(
          SUM(CASE WHEN p.entry_type = 'payment' THEN p.amount_paise ELSE -p.amount_paise END),
          0
        )::bigint
      ELSE NULL::bigint
    END AS total_paise
    FROM public.payments p
    WHERE v_can_view_financials
      AND p.gym_id = p_gym_id
      AND p.payment_date BETWEEN v_month_start AND LEAST(v_month_end, v_today)
  ),
  verified_outstanding AS (
    SELECT CASE
      WHEN v_can_view_financials THEN
        COALESCE(SUM(po.balance_paise), 0)::bigint
      ELSE NULL::bigint
    END AS total_paise
    FROM public.payment_obligations po
    INNER JOIN public.memberships ms
      ON ms.id = po.membership_id
      AND ms.gym_id = p_gym_id
    WHERE v_can_view_financials
      AND po.gym_id = p_gym_id
      AND po.status IN ('pending', 'partial', 'overdue')
      AND ms.verification_status = 'verified'
      AND ms.status <> 'cancelled'
  ),
  active_members AS (
    SELECT COUNT(DISTINCT ms.member_id)::bigint AS cnt
    FROM public.memberships ms
    INNER JOIN scoped_members sm ON sm.id = ms.member_id
    WHERE ms.gym_id = p_gym_id
      AND ms.status = 'active'
      AND (ms.start_date IS NULL OR ms.start_date <= v_today)
      AND (ms.end_date IS NULL OR ms.end_date >= v_today)
  ),
  expiring_week AS (
    SELECT COUNT(*)::bigint AS cnt
    FROM public.memberships ms
    INNER JOIN scoped_members sm ON sm.id = ms.member_id
    WHERE ms.gym_id = p_gym_id
      AND ms.status = 'active'
      AND (ms.start_date IS NULL OR ms.start_date <= v_today)
      AND ms.end_date BETWEEN v_today AND (v_today + 7)
  ),
  member_counts AS (
    SELECT
      COUNT(*) FILTER (WHERE sm.record_verification_status <> 'verified')::bigint AS unverified_cnt,
      COUNT(*)::bigint AS total_cnt
    FROM scoped_members sm
  )
  SELECT
    (SELECT total_paise FROM month_collections),
    (SELECT cnt FROM active_members),
    (SELECT total_paise FROM verified_outstanding),
    (SELECT cnt FROM expiring_week),
    (SELECT unverified_cnt FROM member_counts),
    (SELECT total_cnt FROM member_counts);
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_metrics(uuid) TO authenticated;
