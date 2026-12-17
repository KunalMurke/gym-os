-- Phase 4: Deny-by-default RLS, least-privilege grants, and transactional payment RPCs

REVOKE ALL ON TABLE public.payment_obligations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.payment_obligations TO service_role;
GRANT ALL ON TABLE public.payments TO service_role;
GRANT ALL ON TABLE public.audit_logs TO service_role;

ALTER TABLE public.payment_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_obligations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Owners can only SELECT financial tables; all mutations go through transactional RPCs
GRANT SELECT ON TABLE public.payment_obligations TO authenticated;
GRANT SELECT ON TABLE public.payments TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

CREATE POLICY payment_obligations_select_owner
  ON public.payment_obligations FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY payments_select_owner
  ON public.payments FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY audit_logs_select_owner
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

-- Transactional RPC: Record Cash or Confirmed Direct UPI Payment
CREATE OR REPLACE FUNCTION public.record_manual_payment(
  p_gym_id uuid,
  p_membership_id uuid,
  p_amount_paise integer,
  p_method text,
  p_upi_confirmed boolean DEFAULT false,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_external_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_activate_partial_override boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_idem_key text := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::text);
  v_payload_hash text;
  v_existing public.payments%ROWTYPE;
  v_ms public.memberships%ROWTYPE;
  v_obl public.payment_obligations%ROWTYPE;
  v_settings public.gym_settings%ROWTYPE;
  v_gym_tz text := 'Asia/Kolkata';
  v_today date;
  v_new_paid integer;
  v_new_balance integer;
  v_new_obl_status text;
  v_new_ms_status text;
  v_receipt_no text;
  v_payment_id uuid;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive';
  END IF;

  IF p_method NOT IN ('cash', 'upi_direct') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_method = 'upi_direct' AND NOT COALESCE(p_upi_confirmed, false) THEN
    RAISE EXCEPTION 'Direct UPI payment requires explicit confirmation that funds were received';
  END IF;

  v_payload_hash := encode(
    digest(
      p_membership_id::text || '|' || p_amount_paise::text || '|' || p_method || '|' || COALESCE(p_payment_date::text, ''),
      'sha256'
    ),
    'hex'
  );

  -- Idempotency check
  SELECT * INTO v_existing
  FROM public.payments
  WHERE gym_id = p_gym_id AND idempotency_key = v_idem_key;

  IF FOUND THEN
    IF v_existing.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'Conflicting payload for idempotency key';
    END IF;
    RETURN jsonb_build_object(
      'payment_id', v_existing.id,
      'receipt_number', v_existing.receipt_number,
      'remaining_balance_paise', v_existing.remaining_balance_after_paise,
      'idempotent_replay', true
    );
  END IF;

  -- Lock membership row
  SELECT * INTO v_ms
  FROM public.memberships
  WHERE id = p_membership_id AND gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership not found for this gym';
  END IF;

  IF v_ms.agreed_price_paise IS NULL THEN
    RAISE EXCEPTION 'Cannot record payment for membership with unknown agreed price';
  END IF;

  -- Ensure & lock obligation row
  INSERT INTO public.payment_obligations (
    gym_id, member_id, membership_id, total_due_paise, amount_paid_paise, due_date, status
  ) VALUES (
    p_gym_id, v_ms.member_id, v_ms.id, v_ms.agreed_price_paise, 0, v_ms.start_date, 'pending'
  )
  ON CONFLICT (membership_id) DO NOTHING;

  SELECT * INTO v_obl
  FROM public.payment_obligations
  WHERE membership_id = v_ms.id AND gym_id = p_gym_id
  FOR UPDATE;

  IF p_amount_paise > v_obl.balance_paise THEN
    RAISE EXCEPTION 'Payment amount exceeds remaining balance';
  END IF;

  v_new_paid := v_obl.amount_paid_paise + p_amount_paise;
  v_new_balance := v_obl.total_due_paise - v_new_paid;
  v_new_obl_status := CASE WHEN v_new_balance = 0 THEN 'paid' ELSE 'partial' END;

  UPDATE public.payment_obligations
  SET amount_paid_paise = v_new_paid, status = v_new_obl_status
  WHERE id = v_obl.id;

  v_receipt_no := 'REC-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number, entry_type,
    amount_paise, method, upi_confirmed, external_reference, notes,
    payment_date, idempotency_key, payload_hash,
    remaining_balance_after_paise, recorded_by_user_id
  ) VALUES (
    p_gym_id, v_ms.member_id, v_obl.id, v_receipt_no, 'payment',
    p_amount_paise, p_method, COALESCE(p_upi_confirmed, false),
    NULLIF(trim(COALESCE(p_external_reference, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    COALESCE(p_payment_date, CURRENT_DATE),
    v_idem_key, v_payload_hash, v_new_balance, v_user_id
  )
  RETURNING id INTO v_payment_id;

  -- Evaluate membership activation using gym settings & timezone
  SELECT timezone INTO v_gym_tz FROM public.gyms WHERE id = p_gym_id;
  SELECT * INTO v_settings FROM public.gym_settings WHERE gym_id = p_gym_id;
  v_today := (now() AT TIME ZONE COALESCE(v_gym_tz, 'Asia/Kolkata'))::date;

  v_new_ms_status := v_ms.status;
  IF v_ms.end_date IS NOT NULL AND v_ms.end_date < v_today THEN
    v_new_ms_status := 'expired';
  ELSIF v_ms.start_date IS NOT NULL AND v_ms.start_date > v_today THEN
    v_new_ms_status := 'pending_payment';
  ELSIF v_new_balance = 0 OR COALESCE(v_settings.activate_on_partial_payment, false) OR COALESCE(p_activate_partial_override, false) THEN
    v_new_ms_status := 'active';
  END IF;

  IF v_new_ms_status <> v_ms.status THEN
    UPDATE public.memberships SET status = v_new_ms_status WHERE id = v_ms.id;
  END IF;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, metadata_json
  ) VALUES (
    p_gym_id, v_user_id, 'payment', v_payment_id, 'record_payment',
    jsonb_build_object(
      'amount_paise', p_amount_paise,
      'method', p_method,
      'remaining_balance_paise', v_new_balance,
      'membership_status', v_new_ms_status
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_no,
    'remaining_balance_paise', v_new_balance,
    'membership_status', v_new_ms_status,
    'idempotent_replay', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_manual_payment(uuid, uuid, integer, text, boolean, date, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_manual_payment(uuid, uuid, integer, text, boolean, date, text, text, text, boolean) TO authenticated;

-- Transactional RPC: Reverse a Payment (Append-only Refund or Correction)
CREATE OR REPLACE FUNCTION public.reverse_payment(
  p_gym_id uuid,
  p_payment_id uuid,
  p_entry_type text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_orig public.payments%ROWTYPE;
  v_obl public.payment_obligations%ROWTYPE;
  v_ms public.memberships%ROWTYPE;
  v_settings public.gym_settings%ROWTYPE;
  v_new_paid integer;
  v_new_balance integer;
  v_new_obl_status text;
  v_new_ms_status text;
  v_reversal_id uuid;
  v_receipt_no text;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  IF p_entry_type NOT IN ('refund', 'correction') THEN
    RAISE EXCEPTION 'Reversal type must be refund or correction';
  END IF;

  IF char_length(trim(COALESCE(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Reversal reason is required';
  END IF;

  SELECT * INTO v_orig
  FROM public.payments
  WHERE id = p_payment_id AND gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original payment not found';
  END IF;

  IF v_orig.entry_type <> 'payment' THEN
    RAISE EXCEPTION 'Only original payments can be reversed';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE related_payment_id = v_orig.id) THEN
    RAISE EXCEPTION 'Payment has already been reversed';
  END IF;

  SELECT * INTO v_obl
  FROM public.payment_obligations
  WHERE id = v_orig.obligation_id AND gym_id = p_gym_id
  FOR UPDATE;

  v_new_paid := GREATEST(0, v_obl.amount_paid_paise - v_orig.amount_paise);
  v_new_balance := v_obl.total_due_paise - v_new_paid;
  v_new_obl_status := CASE WHEN v_new_paid = 0 THEN 'pending' ELSE 'partial' END;

  UPDATE public.payment_obligations
  SET amount_paid_paise = v_new_paid, status = v_new_obl_status
  WHERE id = v_obl.id;

  v_receipt_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number, entry_type,
    amount_paise, method, upi_confirmed, payment_date,
    related_payment_id, reversal_reason, idempotency_key, payload_hash,
    remaining_balance_after_paise, recorded_by_user_id
  ) VALUES (
    p_gym_id, v_orig.member_id, v_obl.id, v_receipt_no, p_entry_type,
    v_orig.amount_paise, 'adjustment', false, CURRENT_DATE,
    v_orig.id, trim(p_reason), 'rev-' || v_orig.id::text, v_orig.payload_hash,
    v_new_balance, v_user_id
  )
  RETURNING id INTO v_reversal_id;

  -- Recalculate membership status
  SELECT * INTO v_ms FROM public.memberships WHERE id = v_obl.membership_id FOR UPDATE;
  SELECT * INTO v_settings FROM public.gym_settings WHERE gym_id = p_gym_id;

  v_new_ms_status := v_ms.status;
  IF v_ms.status = 'active' AND v_new_balance > 0 THEN
    IF v_new_paid = 0 OR NOT COALESCE(v_settings.activate_on_partial_payment, false) THEN
      v_new_ms_status := 'pending_payment';
      UPDATE public.memberships SET status = v_new_ms_status WHERE id = v_ms.id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, reason, metadata_json
  ) VALUES (
    p_gym_id, v_user_id, 'payment', v_reversal_id, 'reverse_payment', trim(p_reason),
    jsonb_build_object(
      'original_payment_id', v_orig.id,
      'entry_type', p_entry_type,
      'amount_paise', v_orig.amount_paise,
      'remaining_balance_paise', v_new_balance
    )
  );

  RETURN jsonb_build_object(
    'reversal_id', v_reversal_id,
    'receipt_number', v_receipt_no,
    'remaining_balance_paise', v_new_balance,
    'membership_status', v_new_ms_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reverse_payment(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reverse_payment(uuid, uuid, text, text) TO authenticated;
