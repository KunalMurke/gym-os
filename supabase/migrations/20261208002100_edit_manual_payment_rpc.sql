-- Stage 3: Atomic owner-only Edit Payment RPC (reversal + replacement in single transaction)
CREATE OR REPLACE FUNCTION public.edit_manual_payment(
  p_gym_id uuid,
  p_payment_id uuid,
  p_new_amount_paise integer,
  p_new_method text,
  p_new_payment_date date,
  p_new_reference text DEFAULT NULL,
  p_new_notes text DEFAULT NULL,
  p_reason text DEFAULT 'Payment correction',
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orig public.payments%ROWTYPE;
  v_ob public.payment_obligations%ROWTYPE;
  v_paid_without_orig integer;
  v_available integer;
  v_new_paid integer;
  v_remaining_after integer;
  v_corr_id uuid;
  v_new_pay_id uuid;
  v_idem text;
BEGIN
  IF NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only an active gym owner can edit payments';
  END IF;

  IF p_new_amount_paise IS NULL OR p_new_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Replacement amount must be positive';
  END IF;

  IF p_new_method NOT IN ('cash', 'upi_direct') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_new_method;
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'edit-' || p_payment_id::text || '-' || p_new_amount_paise::text);

  -- Idempotency check
  SELECT id INTO v_new_pay_id
  FROM public.payments
  WHERE gym_id = p_gym_id AND idempotency_key = v_idem;
  IF FOUND THEN
    RETURN jsonb_build_object('payment_id', v_new_pay_id, 'idempotent', true);
  END IF;

  SELECT * INTO v_orig
  FROM public.payments
  WHERE id = p_payment_id AND gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_orig.entry_type <> 'payment' THEN
    RAISE EXCEPTION 'Only confirmed payment entries can be edited';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE related_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'Payment has already been reversed or corrected';
  END IF;

  SELECT * INTO v_ob
  FROM public.payment_obligations
  WHERE id = v_orig.obligation_id
  FOR UPDATE;

  v_paid_without_orig := GREATEST(0, v_ob.amount_paid_paise - v_orig.amount_paise);
  v_available := GREATEST(0, v_ob.total_due_paise - v_paid_without_orig);

  IF p_new_amount_paise > v_available THEN
    RAISE EXCEPTION 'Replacement amount (%) exceeds available balance (%)', p_new_amount_paise, v_available;
  END IF;

  -- 1. Insert correction reversal for original payment
  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number, entry_type,
    amount_paise, method, upi_confirmed, payment_date, related_payment_id,
    reversal_reason, idempotency_key, payload_hash, remaining_balance_after_paise,
    recorded_by_user_id
  ) VALUES (
    p_gym_id, v_orig.member_id, v_orig.obligation_id,
    'COR-' || upper(substr(gen_random_uuid()::text, 1, 8)),
    'correction', v_orig.amount_paise, v_orig.method, v_orig.upi_confirmed,
    CURRENT_DATE, p_payment_id, COALESCE(NULLIF(trim(p_reason), ''), 'Payment correction'),
    'cor-' || v_idem, md5('cor-' || v_idem), v_available, auth.uid()
  )
  RETURNING id INTO v_corr_id;

  -- 2. Insert replacement payment
  v_new_paid := v_paid_without_orig + p_new_amount_paise;
  v_remaining_after := GREATEST(0, v_ob.total_due_paise - v_new_paid);

  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number, entry_type,
    amount_paise, method, upi_confirmed, external_reference, notes,
    payment_date, idempotency_key, payload_hash, remaining_balance_after_paise,
    recorded_by_user_id
  ) VALUES (
    p_gym_id, v_orig.member_id, v_orig.obligation_id,
    'RCP-' || upper(substr(gen_random_uuid()::text, 1, 8)),
    'payment', p_new_amount_paise, p_new_method, (p_new_method = 'upi_direct'),
    p_new_reference, p_new_notes, COALESCE(p_new_payment_date, CURRENT_DATE),
    v_idem, md5(v_idem || ':' || p_new_amount_paise::text), v_remaining_after, auth.uid()
  )
  RETURNING id INTO v_new_pay_id;

  -- 3. Update obligation
  UPDATE public.payment_obligations
  SET amount_paid_paise = v_new_paid,
      status = CASE
        WHEN v_new_paid >= total_due_paise THEN 'paid'
        WHEN v_new_paid > 0 THEN 'partial'
        ELSE 'pending'
      END
  WHERE id = v_ob.id;

  -- 4. Audit log
  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, reason, metadata_json
  ) VALUES (
    p_gym_id, auth.uid(), 'payment', p_payment_id, 'payment_edited', p_reason,
    jsonb_build_object(
      'correction_id', v_corr_id,
      'replacement_payment_id', v_new_pay_id,
      'old_amount_paise', v_orig.amount_paise,
      'new_amount_paise', p_new_amount_paise,
      'new_method', p_new_method
    )
  );

  RETURN jsonb_build_object(
    'correction_id', v_corr_id,
    'payment_id', v_new_pay_id,
    'remaining_balance_paise', v_remaining_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.edit_manual_payment(uuid, uuid, integer, text, date, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.edit_manual_payment(uuid, uuid, integer, text, date, text, text, text, text) TO authenticated;
