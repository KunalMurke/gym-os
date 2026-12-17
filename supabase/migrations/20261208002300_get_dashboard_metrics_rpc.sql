-- Server-side Dashboard aggregation RPC (avoids 1,000-row PostgREST truncation)
-- Uses SECURITY INVOKER so PostgreSQL RLS on all tenant tables is strictly enforced.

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
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_gym_tz text;
  v_today date;
  v_month_start date;
  v_month_end date;
  v_can_view_financials boolean;
BEGIN
  SELECT COALESCE(timezone, 'Asia/Kolkata')
  INTO v_gym_tz
  FROM public.gyms
  WHERE id = p_gym_id;

  IF v_gym_tz IS NULL THEN
    v_gym_tz := 'Asia/Kolkata';
  END IF;

  v_today := (now() AT TIME ZONE v_gym_tz)::date;
  v_month_start := date_trunc('month', v_today)::date;
  v_month_end := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;

  -- Explicit financial aggregate authorization:
  -- Managers with only record_payments must NOT receive gym-wide revenue/outstanding totals.
  v_can_view_financials :=
    public.is_gym_owner(p_gym_id)
    OR public.has_gym_permission(p_gym_id, 'view_reports')
    OR public.has_active_support_access(p_gym_id);

  RETURN QUERY
  WITH month_collections AS (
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
    INNER JOIN public.members m
      ON m.id = ms.member_id
      AND m.gym_id = p_gym_id
      AND m.is_archived = false
    WHERE ms.gym_id = p_gym_id
      AND ms.status = 'active'
      AND (ms.start_date IS NULL OR ms.start_date <= v_today)
      AND (ms.end_date IS NULL OR ms.end_date >= v_today)
  ),
  expiring_week AS (
    SELECT COUNT(*)::bigint AS cnt
    FROM public.memberships ms
    INNER JOIN public.members m
      ON m.id = ms.member_id
      AND m.gym_id = p_gym_id
      AND m.is_archived = false
    WHERE ms.gym_id = p_gym_id
      AND ms.status = 'active'
      AND (ms.start_date IS NULL OR ms.start_date <= v_today)
      AND ms.end_date BETWEEN v_today AND (v_today + 7)
  ),
  member_counts AS (
    SELECT
      COUNT(*) FILTER (WHERE m.record_verification_status <> 'verified')::bigint AS unverified_cnt,
      COUNT(*)::bigint AS total_cnt
    FROM public.members m
    WHERE m.gym_id = p_gym_id
      AND m.is_archived = false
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

REVOKE ALL ON FUNCTION public.get_dashboard_metrics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_metrics(uuid) TO authenticated;
