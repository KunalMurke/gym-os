-- Atomic SECURITY DEFINER RPC to record a confirmed PT payment against a typed PT obligation
CREATE OR REPLACE FUNCTION public.record_pt_payment(
  p_gym_id uuid,
  p_obligation_id uuid,
  p_amount_paise integer,
  p_method text,
  p_payment_date date,
  p_external_reference text,
  p_notes text,
  p_idempotency_key text,
  p_upi_confirmed boolean DEFAULT true
)
RETURNS TABLE (payment_id uuid, receipt_number text, remaining_balance_paise integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ob public.payment_obligations%ROWTYPE;
  v_existing public.payments%ROWTYPE;
  v_new_paid integer;
  v_remaining integer;
  v_receipt text;
  v_pay_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.has_gym_permission(p_gym_id, 'record_payments'), false) THEN
    RAISE EXCEPTION 'Not authorized to record payments';
  END IF;

  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive';
  END IF;

  IF p_method NOT IN ('cash', 'upi_direct') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_method;
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing
  FROM public.payments
  WHERE gym_id = p_gym_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN QUERY SELECT v_existing.id, v_existing.receipt_number, v_existing.remaining_balance_after_paise;
    RETURN;
  END IF;

  SELECT * INTO v_ob
  FROM public.payment_obligations
  WHERE id = p_obligation_id AND gym_id = p_gym_id AND obligation_type = 'pt'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PT payment obligation not found';
  END IF;

  v_new_paid := v_ob.amount_paid_paise + p_amount_paise;
  IF v_new_paid > v_ob.total_due_paise THEN
    RAISE EXCEPTION 'Payment exceeds remaining PT balance';
  END IF;

  v_remaining := v_ob.total_due_paise - v_new_paid;
  v_receipt := 'PT-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  UPDATE public.payment_obligations
  SET
    amount_paid_paise = v_new_paid,
    status = CASE WHEN v_remaining = 0 THEN 'paid' ELSE 'partial' END,
    updated_at = now()
  WHERE id = v_ob.id;

  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number,
    entry_type, amount_paise, method, upi_confirmed,
    external_reference, notes, payment_date,
    idempotency_key, payload_hash, remaining_balance_after_paise,
    recorded_by_user_id
  ) VALUES (
    p_gym_id, v_ob.member_id, v_ob.id, v_receipt,
    'payment', p_amount_paise, p_method, COALESCE(p_upi_confirmed, false),
    p_external_reference, p_notes, COALESCE(p_payment_date, CURRENT_DATE),
    p_idempotency_key, md5(p_idempotency_key || ':' || p_amount_paise::text), v_remaining,
    auth.uid()
  )
  RETURNING id INTO v_pay_id;

  RETURN QUERY SELECT v_pay_id, v_receipt, v_remaining;
END;
$$;

REVOKE ALL ON FUNCTION public.record_pt_payment(
  uuid, uuid, integer, text, date, text, text, text, boolean
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_pt_payment(
  uuid, uuid, integer, text, date, text, text, text, boolean
) TO authenticated;
