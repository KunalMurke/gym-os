-- Phase 5: Deny-by-default RLS, least-privilege grants, and automation/consent RPCs

REVOKE ALL ON TABLE public.message_templates FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.reminder_rules FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.reminder_jobs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_conversations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.webhook_events FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.message_templates TO service_role;
GRANT ALL ON TABLE public.reminder_rules TO service_role;
GRANT ALL ON TABLE public.reminder_jobs TO service_role;
GRANT ALL ON TABLE public.whatsapp_conversations TO service_role;
GRANT ALL ON TABLE public.whatsapp_messages TO service_role;
GRANT ALL ON TABLE public.webhook_events TO service_role;

ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON TABLE public.message_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.reminder_rules TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.reminder_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.whatsapp_conversations TO authenticated;
GRANT SELECT, INSERT ON TABLE public.whatsapp_messages TO authenticated;
-- webhook_events: no grants to authenticated or anon (service_role only)

CREATE POLICY message_templates_owner_all
  ON public.message_templates FOR ALL TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY reminder_rules_owner_all
  ON public.reminder_rules FOR ALL TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY reminder_jobs_owner_select
  ON public.reminder_jobs FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY reminder_jobs_owner_update
  ON public.reminder_jobs FOR UPDATE TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY wa_conversations_owner_all
  ON public.whatsapp_conversations FOR ALL TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY wa_messages_owner_select
  ON public.whatsapp_messages FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY wa_messages_owner_insert
  ON public.whatsapp_messages FOR INSERT TO authenticated
  WITH CHECK (public.is_gym_owner(gym_id));

-- Seed default templates & reminder rules for a gym
CREATE OR REPLACE FUNCTION public.seed_default_gym_automation(p_gym_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tpl_upcoming uuid;
  v_tpl_expiry uuid;
  v_tpl_payment uuid;
  v_tpl_partial uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.message_templates (gym_id, template_key, name, body_text, approval_status)
  VALUES
    (p_gym_id, 'upcoming_renewal', 'Upcoming Membership Renewal', 'Hi [Member Name], your membership at [Gym Name] expires on [Expiry Date]. Please contact us to renew your membership and continue your training. Thank you!', 'draft'),
    (p_gym_id, 'membership_expiry', 'Membership Expiry Today', 'Hi [Member Name], your membership at [Gym Name] expires today ([Expiry Date]). Reach out to us to renew and keep your access active.', 'draft'),
    (p_gym_id, 'outstanding_payment', 'Outstanding Payment Reminder', 'Hi [Member Name], a payment of [Amount Due] is pending for your [Gym Name] membership. Please settle at the desk or reply here.', 'draft'),
    (p_gym_id, 'partial_balance', 'Partial Balance Reminder', 'Hi [Member Name], your remaining balance of [Amount Due] at [Gym Name] is due. Thank you for training with us!', 'draft'),
    (p_gym_id, 'payment_ack', 'Payment Acknowledgement', 'Thank you [Member Name]! We received your payment of [Amount Paid] at [Gym Name].', 'draft')
  ON CONFLICT (gym_id, template_key) DO NOTHING;

  SELECT id INTO v_tpl_upcoming FROM public.message_templates WHERE gym_id = p_gym_id AND template_key = 'upcoming_renewal';
  SELECT id INTO v_tpl_expiry FROM public.message_templates WHERE gym_id = p_gym_id AND template_key = 'membership_expiry';
  SELECT id INTO v_tpl_payment FROM public.message_templates WHERE gym_id = p_gym_id AND template_key = 'outstanding_payment';
  SELECT id INTO v_tpl_partial FROM public.message_templates WHERE gym_id = p_gym_id AND template_key = 'partial_balance';

  INSERT INTO public.reminder_rules (gym_id, rule_key, name, trigger_type, offset_days, is_enabled, template_id)
  VALUES
    (p_gym_id, 'pre_expiry_7d', '7 days before expiry', 'pre_expiry', -7, true, v_tpl_upcoming),
    (p_gym_id, 'pre_expiry_3d', '3 days before expiry', 'pre_expiry', -3, true, v_tpl_upcoming),
    (p_gym_id, 'expiry_today', 'On expiry date', 'expiry_today', 0, true, v_tpl_expiry),
    (p_gym_id, 'post_expiry_3d', '3 days after expiry', 'post_expiry', 3, true, v_tpl_expiry),
    (p_gym_id, 'post_expiry_7d', '7 days after expiry', 'post_expiry', 7, false, v_tpl_expiry),
    (p_gym_id, 'payment_due', 'Outstanding payment due', 'payment_due', 0, true, v_tpl_payment),
    (p_gym_id, 'partial_due', 'Partial balance due', 'partial_due', 0, true, v_tpl_partial)
  ON CONFLICT (gym_id, rule_key) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_gym_automation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seed_default_gym_automation(uuid) TO authenticated;

-- Update member WhatsApp consent with audit log
CREATE OR REPLACE FUNCTION public.update_member_whatsapp_consent(
  p_gym_id uuid,
  p_member_id uuid,
  p_opt_in boolean,
  p_source text DEFAULT 'owner_manual'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL OR NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  IF p_opt_in THEN
    UPDATE public.members
    SET whatsapp_opt_in = true,
        whatsapp_opt_in_source = COALESCE(NULLIF(trim(p_source), ''), 'owner_manual'),
        whatsapp_opt_in_at = now(),
        whatsapp_opted_out_at = NULL
    WHERE id = p_member_id AND gym_id = p_gym_id;
  ELSE
    UPDATE public.members
    SET whatsapp_opt_in = false,
        whatsapp_opted_out_at = now()
    WHERE id = p_member_id AND gym_id = p_gym_id;
  END IF;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, metadata_json
  ) VALUES (
    p_gym_id, v_user_id, 'member', p_member_id,
    CASE WHEN p_opt_in THEN 'whatsapp_opt_in' ELSE 'whatsapp_opt_out' END,
    jsonb_build_object('source', p_source)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_member_whatsapp_consent(uuid, uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_member_whatsapp_consent(uuid, uuid, boolean, text) TO authenticated;

-- Transactional worker claiming with stale-job recovery
CREATE OR REPLACE FUNCTION public.claim_due_reminder_jobs(
  p_gym_id uuid,
  p_limit integer DEFAULT 20
)
RETURNS SETOF public.reminder_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Recover stale claimed jobs older than 10 minutes
  UPDATE public.reminder_jobs
  SET status = 'queued', claimed_at = NULL
  WHERE gym_id = p_gym_id
    AND status = 'claimed'
    AND claimed_at < now() - interval '10 minutes';

  RETURN QUERY
  WITH picked AS (
    SELECT id
    FROM public.reminder_jobs
    WHERE gym_id = p_gym_id
      AND status = 'queued'
      AND scheduled_for <= CURRENT_DATE
      AND (next_retry_at IS NULL OR next_retry_at <= now())
    ORDER BY scheduled_for ASC, created_at ASC
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.reminder_jobs j
  SET status = 'claimed',
      claimed_at = now(),
      attempts = j.attempts + 1
  FROM picked
  WHERE j.id = picked.id
  RETURNING j.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_reminder_jobs(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_due_reminder_jobs(uuid, integer) TO service_role;
