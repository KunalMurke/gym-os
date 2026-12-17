-- Fix column name (total_due_paise) and status ('partial') in review_payment_submission
CREATE OR REPLACE FUNCTION public.review_payment_submission(
  p_submission_id uuid,
  p_action text,
  p_rejection_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sub public.payment_submissions%ROWTYPE;
  v_is_owner boolean;
  v_payment_id uuid;
  v_ob public.payment_obligations%ROWTYPE;
  v_remaining integer;
  v_new_paid integer;
BEGIN
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action: %', p_action;
  END IF;

  SELECT * INTO v_sub
  FROM public.payment_submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment submission not found';
  END IF;

  IF v_sub.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment submission is already %', v_sub.status;
  END IF;

  IF v_sub.submitted_by = auth.uid() AND NOT public.is_gym_owner(v_sub.gym_id) THEN
    RAISE EXCEPTION 'Staff cannot approve their own payment submissions';
  END IF;

  SELECT public.is_gym_owner(v_sub.gym_id) INTO v_is_owner;
  IF NOT v_is_owner THEN
    RAISE EXCEPTION 'Only an active gym owner can review payment submissions';
  END IF;

  IF p_action = 'reject' THEN
    UPDATE public.payment_submissions
    SET status = 'rejected',
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        rejection_reason = p_rejection_reason
    WHERE id = p_submission_id;

    IF v_sub.obligation_id IS NOT NULL THEN
      SELECT * INTO v_ob FROM public.payment_obligations WHERE id = v_sub.obligation_id;
      IF FOUND THEN
        v_remaining := GREATEST(0, v_ob.total_due_paise - v_ob.amount_paid_paise);
        INSERT INTO public.payment_reconciliations (
          gym_id,
          obligation_id,
          provider_payment_id,
          captured_amount_paise,
          remaining_balance_paise,
          issue_type,
          status,
          notes
        ) VALUES (
          v_sub.gym_id,
          v_sub.obligation_id,
          'submission-' || p_submission_id::text,
          v_sub.amount_paise,
          v_remaining,
          'mismatched_reference',
          'pending_review',
          'Rejected staff payment submission: ' || COALESCE(p_rejection_reason, 'Owner rejected')
        ) ON CONFLICT (provider_payment_id) DO NOTHING;
      END IF;
    END IF;

    INSERT INTO public.audit_logs (
      gym_id, actor_user_id, event_type, entity_type, entity_id, payload
    ) VALUES (
      v_sub.gym_id,
      auth.uid(),
      'payment_submission_rejected',
      'payment_submission',
      p_submission_id,
      jsonb_build_object('amount_paise', v_sub.amount_paise, 'reason', p_rejection_reason)
    );

    RETURN NULL;
  END IF;

  IF v_sub.obligation_id IS NOT NULL THEN
    SELECT * INTO v_ob
    FROM public.payment_obligations
    WHERE id = v_sub.obligation_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked payment obligation not found';
    END IF;

    v_remaining := GREATEST(0, v_ob.total_due_paise - v_ob.amount_paid_paise);
    IF v_remaining = 0 THEN
      RAISE EXCEPTION 'Obligation is already fully settled';
    END IF;
    IF v_sub.amount_paise > v_remaining THEN
      RAISE EXCEPTION 'Submitted amount (%) exceeds remaining balance (%)', v_sub.amount_paise, v_remaining;
    END IF;

    v_new_paid := v_ob.amount_paid_paise + v_sub.amount_paise;
    UPDATE public.payment_obligations
    SET amount_paid_paise = v_new_paid,
        status = CASE
          WHEN v_new_paid >= total_due_paise THEN 'paid'
          ELSE 'partial'
        END
    WHERE id = v_ob.id;
  END IF;

  INSERT INTO public.payments (
    gym_id,
    member_id,
    membership_id,
    obligation_id,
    amount_paise,
    payment_method,
    reference_code,
    notes,
    recorded_by
  ) VALUES (
    v_sub.gym_id,
    v_sub.member_id,
    v_sub.membership_id,
    v_sub.obligation_id,
    v_sub.amount_paise,
    v_sub.payment_method,
    v_sub.reference_code,
    v_sub.notes,
    auth.uid()
  )
  RETURNING id INTO v_payment_id;

  IF v_sub.membership_id IS NOT NULL THEN
    UPDATE public.memberships
    SET status = 'active'
    WHERE id = v_sub.membership_id
      AND status = 'pending_payment';
  END IF;

  UPDATE public.payment_submissions
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      approved_payment_id = v_payment_id
  WHERE id = p_submission_id;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, event_type, entity_type, entity_id, payload
  ) VALUES (
    v_sub.gym_id,
    auth.uid(),
    'payment_submission_approved',
    'payment_submission',
    p_submission_id,
    jsonb_build_object('payment_id', v_payment_id, 'amount_paise', v_sub.amount_paise)
  );

  RETURN v_payment_id;
END;
$$;
