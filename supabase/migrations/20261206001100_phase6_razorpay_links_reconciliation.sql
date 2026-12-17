-- Phase 6: Razorpay payment provider config, payment links, reconciliation, and webhook settlement

-- 1. Allow 'razorpay_link' in payments.method
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_method_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_method_check
  CHECK (method IN ('cash', 'upi_direct', 'razorpay_link', 'adjustment'));

-- 2. Gym Payment Provider Config (public key_id only; secrets stay in Edge Function env)
CREATE TABLE IF NOT EXISTS public.gym_payment_configs (
  gym_id uuid PRIMARY KEY REFERENCES public.gyms(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay')),
  mode text NOT NULL DEFAULT 'test' CHECK (mode IN ('test', 'live')),
  is_enabled boolean NOT NULL DEFAULT false,
  key_id text,
  merchant_account_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_gym_payment_configs_updated_at
  BEFORE UPDATE ON public.gym_payment_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Payment Links
CREATE TABLE IF NOT EXISTS public.payment_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  obligation_id uuid NOT NULL,
  razorpay_link_id text NOT NULL UNIQUE,
  short_url text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'paid', 'expired', 'cancelled')),
  expires_at timestamptz,
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_payment_links_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_links_obligation_same_gym
    FOREIGN KEY (obligation_id, gym_id) REFERENCES public.payment_obligations(id, gym_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_links_gym_status
  ON public.payment_links(gym_id, status);

CREATE TRIGGER trg_payment_links_updated_at
  BEFORE UPDATE ON public.payment_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Payment Reconciliations (for captured external payments exceeding remaining balance)
CREATE TABLE IF NOT EXISTS public.payment_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  obligation_id uuid NOT NULL,
  provider_payment_id text NOT NULL UNIQUE,
  captured_amount_paise integer NOT NULL CHECK (captured_amount_paise > 0),
  remaining_balance_paise integer NOT NULL CHECK (remaining_balance_paise >= 0),
  issue_type text NOT NULL
    CHECK (issue_type IN ('overpayment_after_manual_settlement', 'mismatched_reference')),
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'resolved')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_reconciliations_obligation_same_gym
    FOREIGN KEY (obligation_id, gym_id) REFERENCES public.payment_obligations(id, gym_id) ON DELETE CASCADE
);

CREATE TRIGGER trg_payment_reconciliations_updated_at
  BEFORE UPDATE ON public.payment_reconciliations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. RLS & Least-Privilege Grants
REVOKE ALL ON TABLE public.gym_payment_configs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_reconciliations FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.gym_payment_configs TO service_role;
GRANT ALL ON TABLE public.payment_links TO service_role;
GRANT ALL ON TABLE public.payment_reconciliations TO service_role;

ALTER TABLE public.gym_payment_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_payment_configs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_links FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliations FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE public.gym_payment_configs TO authenticated;
GRANT SELECT ON TABLE public.payment_links TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.payment_reconciliations TO authenticated;

CREATE POLICY gym_payment_configs_select_owner
  ON public.gym_payment_configs FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY payment_links_select_owner
  ON public.payment_links FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY payment_reconciliations_owner_select
  ON public.payment_reconciliations FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY payment_reconciliations_owner_update
  ON public.payment_reconciliations FOR UPDATE TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- 6. Transactional Razorpay Webhook Settlement RPC (service_role only)
CREATE OR REPLACE FUNCTION public.settle_razorpay_payment(
  p_gym_id uuid,
  p_obligation_id uuid,
  p_razorpay_link_id text,
  p_provider_payment_id text,
  p_amount_paise integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_obl public.payment_obligations%ROWTYPE;
  v_ms public.memberships%ROWTYPE;
  v_existing_pay public.payments%ROWTYPE;
  v_actor_id uuid;
  v_new_paid integer;
  v_new_balance integer;
  v_new_obl_status text;
  v_receipt_no text;
  v_payment_id uuid;
BEGIN
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Captured amount must be positive';
  END IF;

  -- Deduplicate by provider_payment_id
  SELECT * INTO v_existing_pay
  FROM public.payments
  WHERE gym_id = p_gym_id AND idempotency_key = 'rzp:' || p_provider_payment_id;

  IF FOUND THEN
    RETURN jsonb_build_object('status', 'duplicate', 'payment_id', v_existing_pay.id);
  END IF;

  SELECT * INTO v_obl
  FROM public.payment_obligations
  WHERE id = p_obligation_id AND gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Obligation not found';
  END IF;

  -- Handle captured payment exceeding remaining balance (e.g. manual payment happened first)
  IF p_amount_paise > v_obl.balance_paise THEN
    INSERT INTO public.payment_reconciliations (
      gym_id, obligation_id, provider_payment_id, captured_amount_paise,
      remaining_balance_paise, issue_type, notes
    ) VALUES (
      p_gym_id, p_obligation_id, p_provider_payment_id, p_amount_paise,
      v_obl.balance_paise, 'overpayment_after_manual_settlement',
      'Captured Razorpay payment exceeds remaining balance; requires owner review.'
    )
    ON CONFLICT (provider_payment_id) DO NOTHING;

    UPDATE public.payment_links
    SET status = 'paid'
    WHERE razorpay_link_id = p_razorpay_link_id AND gym_id = p_gym_id;

    RETURN jsonb_build_object('status', 'reconciliation_required');
  END IF;

  SELECT auth_user_id INTO v_actor_id
  FROM public.gym_users
  WHERE gym_id = p_gym_id AND role = 'owner' AND is_active = true
  LIMIT 1;

  v_new_paid := v_obl.amount_paid_paise + p_amount_paise;
  v_new_balance := v_obl.total_due_paise - v_new_paid;
  v_new_obl_status := CASE WHEN v_new_balance = 0 THEN 'paid' ELSE 'partial' END;

  UPDATE public.payment_obligations
  SET amount_paid_paise = v_new_paid, status = v_new_obl_status
  WHERE id = v_obl.id;

  v_receipt_no := 'RZP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payments (
    gym_id, member_id, obligation_id, receipt_number, entry_type,
    amount_paise, method, upi_confirmed, external_reference, notes,
    payment_date, idempotency_key, payload_hash,
    remaining_balance_after_paise, recorded_by_user_id
  ) VALUES (
    p_gym_id, v_obl.member_id, v_obl.id, v_receipt_no, 'payment',
    p_amount_paise, 'razorpay_link', true, p_provider_payment_id,
    'Verified Razorpay Payment Link', CURRENT_DATE,
    'rzp:' || p_provider_payment_id, md5(p_provider_payment_id),
    v_new_balance, v_actor_id
  )
  RETURNING id INTO v_payment_id;

  UPDATE public.payment_links
  SET status = 'paid'
  WHERE razorpay_link_id = p_razorpay_link_id AND gym_id = p_gym_id;

  SELECT * INTO v_ms FROM public.memberships WHERE id = v_obl.membership_id FOR UPDATE;
  IF v_ms.status = 'pending_payment' AND v_new_balance = 0 THEN
    UPDATE public.memberships SET status = 'active' WHERE id = v_ms.id;
  END IF;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, metadata_json
  ) VALUES (
    p_gym_id, v_actor_id, 'payment', v_payment_id, 'razorpay_webhook_settlement',
    jsonb_build_object('provider_payment_id', p_provider_payment_id, 'amount_paise', p_amount_paise)
  );

  RETURN jsonb_build_object('status', 'settled', 'payment_id', v_payment_id, 'receipt_number', v_receipt_no);
END;
$$;

REVOKE ALL ON FUNCTION public.settle_razorpay_payment(uuid, uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_razorpay_payment(uuid, uuid, text, text, integer) TO service_role;
