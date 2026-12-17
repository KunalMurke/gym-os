-- Phase 7: Gym branding fields, secure logo storage bucket, and reminder generation RPC

-- 1. Extend gyms with contact & business info
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS business_info text;

-- 2. Secure storage bucket for gym logos (max 2MB, PNG/JPEG/WEBP only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gym-logos',
  'gym-logos',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: owners can manage only their own gym_id folder
CREATE POLICY gym_logos_owner_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'gym-logos'
    AND public.is_gym_owner((storage.foldername(name))[1]::uuid)
  );

CREATE POLICY gym_logos_owner_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'gym-logos'
    AND public.is_gym_owner((storage.foldername(name))[1]::uuid)
  );

CREATE POLICY gym_logos_owner_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'gym-logos'
    AND public.is_gym_owner((storage.foldername(name))[1]::uuid)
  );

-- 3. Transactional Reminder Generation RPC
CREATE OR REPLACE FUNCTION public.generate_reminder_jobs(p_gym_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.gym_settings%ROWTYPE;
  v_rule RECORD;
  v_ms RECORD;
  v_queued integer := 0;
  v_skipped integer := 0;
  v_reason text;
  v_idem text;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_settings FROM public.gym_settings WHERE gym_id = p_gym_id;
  IF NOT COALESCE(v_settings.automation_enabled, false) THEN
    RETURN jsonb_build_object('queued', 0, 'skipped', 0, 'reason', 'automation_disabled');
  END IF;

  FOR v_rule IN
    SELECT * FROM public.reminder_rules
    WHERE gym_id = p_gym_id AND is_enabled = true
  LOOP
    FOR v_ms IN
      SELECT m.id AS member_id, m.phone_e164, m.whatsapp_opt_in, m.whatsapp_opted_out_at,
             m.record_verification_status, m.is_archived,
             ms.id AS membership_id, ms.end_date, ms.agreed_price_paise, ms.status AS ms_status
      FROM public.memberships ms
      JOIN public.members m ON m.id = ms.member_id AND m.gym_id = ms.gym_id
      WHERE ms.gym_id = p_gym_id
        AND ms.end_date IS NOT NULL
        AND ms.end_date + v_rule.offset_days = CURRENT_DATE
    LOOP
      v_idem := v_rule.rule_key || ':' || v_ms.membership_id::text || ':' || CURRENT_DATE::text;
      v_reason := NULL;

      IF v_ms.is_archived THEN
        v_reason := 'Member archived';
      ELSIF v_ms.record_verification_status <> 'verified' THEN
        v_reason := 'Unverified record';
      ELSIF v_ms.phone_e164 IS NULL THEN
        v_reason := 'Missing phone number';
      ELSIF NOT v_ms.whatsapp_opt_in OR v_ms.whatsapp_opted_out_at IS NOT NULL THEN
        v_reason := 'No WhatsApp consent or opted out';
      END IF;

      INSERT INTO public.reminder_jobs (
        gym_id, rule_id, member_id, membership_id, scheduled_for,
        idempotency_key, status, skip_or_fail_reason
      ) VALUES (
        p_gym_id, v_rule.id, v_ms.member_id, v_ms.membership_id, CURRENT_DATE,
        v_idem, CASE WHEN v_reason IS NULL THEN 'queued' ELSE 'skipped' END, v_reason
      )
      ON CONFLICT (gym_id, idempotency_key) DO NOTHING;

      IF FOUND THEN
        IF v_reason IS NULL THEN v_queued := v_queued + 1;
        ELSE v_skipped := v_skipped + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object('queued', v_queued, 'skipped', v_skipped);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_reminder_jobs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_reminder_jobs(uuid) TO authenticated, service_role;
