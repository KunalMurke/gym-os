-- Server-side paginated Pending Payments RPC (25 member groups per page)
-- Applies search, filters, and sorting before pagination; computes complete summary totals.

CREATE OR REPLACE FUNCTION public.get_pending_payments_page(
  p_gym_id uuid,
  p_search text DEFAULT '',
  p_filter text DEFAULT 'all',
  p_sort text DEFAULT 'highest',
  p_page integer DEFAULT 0,
  p_page_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_gym_tz text;
  v_today date;
  v_allowed boolean := false;
  v_summary jsonb;
  v_total_groups bigint;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  v_allowed :=
    COALESCE(public.is_gym_owner(p_gym_id), false)
    OR COALESCE(public.has_active_support_access(p_gym_id), false);

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(g.timezone, 'Asia/Kolkata')
  INTO v_gym_tz
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  v_today := (pg_catalog.now() AT TIME ZONE COALESCE(v_gym_tz, 'Asia/Kolkata'))::date;

  WITH base AS (
    SELECT
      po.id AS obligation_id,
      po.member_id,
      po.membership_id,
      po.total_due_paise,
      po.amount_paid_paise,
      po.balance_paise,
      po.due_date,
      po.status AS obligation_status,
      m.full_name AS member_name,
      m.phone_e164 AS member_phone,
      m.is_archived AS member_archived,
      ms.plan_name_snapshot,
      ms.status AS membership_status,
      ms.end_date AS membership_end_date
    FROM public.payment_obligations po
    INNER JOIN public.members m ON m.id = po.member_id AND m.gym_id = p_gym_id
    INNER JOIN public.memberships ms ON ms.id = po.membership_id AND ms.gym_id = p_gym_id
    WHERE po.gym_id = p_gym_id
      AND po.status IN ('pending', 'partial', 'overdue')
      AND COALESCE(po.balance_paise, 0) > 0
      AND ms.verification_status = 'verified'
      AND ms.status <> 'cancelled'
  ),
  summary_cte AS (
    SELECT jsonb_build_object(
      'total_outstanding_paise', COALESCE(SUM(balance_paise), 0),
      'overdue_paise', COALESCE(SUM(balance_paise) FILTER (WHERE due_date IS NOT NULL AND due_date < v_today), 0),
      'due_today_paise', COALESCE(SUM(balance_paise) FILTER (WHERE due_date = v_today), 0),
      'upcoming_paise', COALESCE(SUM(balance_paise) FILTER (WHERE due_date IS NOT NULL AND due_date > v_today), 0),
      'no_due_date_paise', COALESCE(SUM(balance_paise) FILTER (WHERE due_date IS NULL), 0)
    ) AS s
    FROM base
  ),
  filtered AS (
    SELECT *
    FROM base
    WHERE (
      COALESCE(trim(p_search), '') = ''
      OR member_name ILIKE '%' || trim(p_search) || '%'
      OR member_phone ILIKE '%' || trim(p_search) || '%'
    )
    AND (
      p_filter = 'all'
      OR (p_filter = 'overdue' AND due_date IS NOT NULL AND due_date < v_today)
      OR (p_filter = 'due_today' AND due_date = v_today)
      OR (p_filter = 'upcoming' AND due_date IS NOT NULL AND due_date > v_today)
      OR (p_filter = 'no_due_date' AND due_date IS NULL)
      OR (p_filter = 'partial' AND obligation_status = 'partial')
      OR (p_filter = 'pending' AND obligation_status IN ('pending', 'overdue'))
    )
  ),
  member_groups AS (
    SELECT
      member_id,
      MAX(member_name) AS member_name,
      MAX(member_phone) AS member_phone,
      BOOL_OR(member_archived) AS member_archived,
      SUM(balance_paise)::bigint AS group_balance_paise,
      MIN(due_date) AS earliest_due_date,
      jsonb_agg(
        jsonb_build_object(
          'id', obligation_id,
          'membership_id', membership_id,
          'total_due_paise', total_due_paise,
          'amount_paid_paise', amount_paid_paise,
          'balance_paise', balance_paise,
          'due_date', due_date,
          'status', obligation_status,
          'plan_name_snapshot', plan_name_snapshot,
          'membership_status', membership_status,
          'membership_end_date', membership_end_date
        ) ORDER BY due_date NULLS LAST, obligation_id
      ) AS obligations
    FROM filtered
    GROUP BY member_id
  ),
  paged AS (
    SELECT *
    FROM member_groups
    ORDER BY
      CASE WHEN p_sort = 'highest' THEN group_balance_paise END DESC NULLS LAST,
      CASE WHEN p_sort = 'oldest_due' THEN earliest_due_date END ASC NULLS LAST,
      CASE WHEN p_sort = 'name' THEN member_name END ASC NULLS LAST,
      member_name ASC
    LIMIT GREATEST(1, p_page_size)
    OFFSET GREATEST(0, p_page) * GREATEST(1, p_page_size)
  )
  SELECT
    (SELECT s FROM summary_cte),
    (SELECT COUNT(*) FROM member_groups),
    COALESCE((SELECT jsonb_agg(to_jsonb(paged)) FROM paged), '[]'::jsonb)
  INTO v_summary, v_total_groups, v_rows;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'total_groups', v_total_groups,
    'groups', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_pending_payments_page(uuid, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_payments_page(uuid, text, text, text, integer, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
