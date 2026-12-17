-- Unified deduplicated trainer client access:
-- Grants coaching access via EITHER an active general trainer_assignment OR an active/scheduled pt_agreement,
-- deduplicated per member so a member appears only once in a trainer's My Clients directory.

CREATE OR REPLACE FUNCTION public.get_trainer_assigned_members(p_gym_id uuid)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  phone_e164 text,
  is_archived boolean,
  notes text,
  is_primary boolean,
  plan_name text,
  membership_status text,
  membership_end_date date
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_can_view_phones boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_can_view_phones := COALESCE(public.has_gym_permission(p_gym_id, 'view_trainer_member_phones'), false);

  RETURN QUERY
  WITH trainer_me AS (
    SELECT gu.id AS trainer_user_id
    FROM public.gym_users gu
    WHERE gu.gym_id = p_gym_id
      AND gu.auth_user_id = auth.uid()
      AND gu.is_active = true
      AND gu.invitation_status = 'accepted'
    LIMIT 1
  ),
  eligible_members AS (
    SELECT
      ta.member_id,
      ta.is_primary,
      ta.notes AS assignment_notes
    FROM public.trainer_assignments ta
    JOIN trainer_me tm ON tm.trainer_user_id = ta.trainer_user_id
    WHERE ta.gym_id = p_gym_id
      AND ta.is_active = true
      AND ta.start_date <= CURRENT_DATE
      AND (ta.end_date IS NULL OR ta.end_date >= CURRENT_DATE)

    UNION ALL

    SELECT
      pa.member_id,
      (pa.primary_trainer_user_id = tm.trainer_user_id) AS is_primary,
      pa.notes AS assignment_notes
    FROM public.pt_agreements pa
    JOIN trainer_me tm ON (
      pa.primary_trainer_user_id = tm.trainer_user_id
      OR tm.trainer_user_id = ANY(pa.secondary_trainer_user_ids)
    )
    WHERE pa.gym_id = p_gym_id
      AND pa.status IN ('active', 'scheduled')
      AND pa.start_date <= CURRENT_DATE
      AND (pa.end_date IS NULL OR pa.end_date >= CURRENT_DATE)
  ),
  deduped AS (
    SELECT
      em.member_id,
      BOOL_OR(em.is_primary) AS is_primary,
      MAX(em.assignment_notes) AS assignment_notes
    FROM eligible_members em
    GROUP BY em.member_id
  )
  SELECT
    m.id AS member_id,
    m.full_name,
    CASE WHEN v_can_view_phones THEN m.phone_e164 ELSE NULL END AS phone_e164,
    m.is_archived,
    COALESCE(d.assignment_notes, m.notes) AS notes,
    d.is_primary,
    mp.name AS plan_name,
    mem.status AS membership_status,
    mem.end_date AS membership_end_date
  FROM deduped d
  JOIN public.members m ON m.gym_id = p_gym_id AND m.id = d.member_id
  LEFT JOIN LATERAL (
    SELECT ms.plan_id, ms.status, ms.end_date
    FROM public.memberships ms
    WHERE ms.gym_id = m.gym_id AND ms.member_id = m.id
    ORDER BY ms.end_date DESC NULLS LAST, ms.created_at DESC
    LIMIT 1
  ) mem ON true
  LEFT JOIN public.membership_plans mp ON mp.id = mem.plan_id
  ORDER BY d.is_primary DESC, m.full_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_trainer_assigned_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trainer_assigned_members(uuid) TO authenticated;
