-- Atomic SECURITY DEFINER RPC to create a PT agreement and its typed payment_obligation
CREATE OR REPLACE FUNCTION public.create_pt_agreement_with_obligation(
  p_gym_id uuid,
  p_member_id uuid,
  p_pt_package_id uuid,
  p_package_name_snapshot text,
  p_package_type text,
  p_primary_trainer_user_id uuid,
  p_secondary_trainer_user_ids uuid[],
  p_agreed_fee_paise integer,
  p_start_date date,
  p_end_date date,
  p_purchased_sessions integer,
  p_commission_rate_override numeric(5,2),
  p_notes text,
  p_due_date date
)
RETURNS TABLE (agreement_id uuid, obligation_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ag_id uuid;
  v_ob_id uuid;
  v_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.has_gym_permission(p_gym_id, 'manage_memberships'), false) THEN
    RAISE EXCEPTION 'Not authorized to create PT agreements';
  END IF;

  v_status := CASE WHEN p_start_date > CURRENT_DATE THEN 'scheduled' ELSE 'active' END;

  INSERT INTO public.pt_agreements (
    gym_id, member_id, pt_package_id, package_name_snapshot, package_type,
    primary_trainer_user_id, secondary_trainer_user_ids, agreed_fee_paise,
    start_date, end_date, purchased_sessions, status,
    commission_rate_override, notes, created_by
  ) VALUES (
    p_gym_id, p_member_id, p_pt_package_id, p_package_name_snapshot, p_package_type,
    p_primary_trainer_user_id, COALESCE(p_secondary_trainer_user_ids, '{}'), p_agreed_fee_paise,
    p_start_date, p_end_date, p_purchased_sessions, v_status,
    p_commission_rate_override, p_notes, auth.uid()
  )
  RETURNING id INTO v_ag_id;

  INSERT INTO public.payment_obligations (
    gym_id, member_id, obligation_type, pt_agreement_id, membership_id,
    total_due_paise, amount_paid_paise, due_date, status
  ) VALUES (
    p_gym_id, p_member_id, 'pt', v_ag_id, NULL,
    p_agreed_fee_paise, 0, COALESCE(p_due_date, p_start_date),
    CASE WHEN p_agreed_fee_paise = 0 THEN 'paid' ELSE 'pending' END
  )
  RETURNING id INTO v_ob_id;

  RETURN QUERY SELECT v_ag_id, v_ob_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_pt_agreement_with_obligation(
  uuid, uuid, uuid, text, text, uuid, uuid[], integer, date, date, integer, numeric, text, date
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_pt_agreement_with_obligation(
  uuid, uuid, uuid, text, text, uuid, uuid[], integer, date, date, integer, numeric, text, date
) TO authenticated;
