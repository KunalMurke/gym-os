-- Phase 3: Deny-by-default RLS, least-privilege grants, and authorized CSV import RPC

REVOKE ALL ON TABLE public.membership_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.members FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.memberships FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.membership_plans TO service_role;
GRANT ALL ON TABLE public.members TO service_role;
GRANT ALL ON TABLE public.memberships TO service_role;

ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;

-- Owners can read, insert, and update (archive/edit) within their own gym; no hard DELETE
GRANT SELECT, INSERT, UPDATE ON TABLE public.membership_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.members TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.memberships TO authenticated;

-- membership_plans policies
CREATE POLICY membership_plans_select_owner
  ON public.membership_plans FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY membership_plans_insert_owner
  ON public.membership_plans FOR INSERT TO authenticated
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY membership_plans_update_owner
  ON public.membership_plans FOR UPDATE TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- members policies
CREATE POLICY members_select_owner
  ON public.members FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY members_insert_owner
  ON public.members FOR INSERT TO authenticated
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY members_update_owner
  ON public.members FOR UPDATE TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- memberships policies
CREATE POLICY memberships_select_owner
  ON public.memberships FOR SELECT TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY memberships_insert_owner
  ON public.memberships FOR INSERT TO authenticated
  WITH CHECK (public.is_gym_owner(gym_id));

CREATE POLICY memberships_update_owner
  ON public.memberships FOR UPDATE TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- Authorized atomic CSV import RPC
CREATE OR REPLACE FUNCTION public.import_members_csv(
  p_gym_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
  v_member_id uuid;
  v_full_name text;
  v_phone text;
  v_email text;
  v_notes text;
  v_plan_name text;
  v_agreed_price_paise integer;
  v_start_date date;
  v_end_date date;
  v_verification_status text;
  v_inserted integer := 0;
BEGIN
  IF NOT public.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Unauthorized gym access' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 1000 THEN
    RAISE EXCEPTION 'Invalid or oversized CSV payload (max 1000 rows)';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_full_name := trim(COALESCE(v_row ->> 'full_name', ''));
    IF char_length(v_full_name) = 0 THEN
      RAISE EXCEPTION 'Member full_name is required';
    END IF;

    v_phone := NULLIF(trim(COALESCE(v_row ->> 'phone_e164', '')), '');
    v_email := NULLIF(trim(COALESCE(v_row ->> 'email', '')), '');
    v_notes := NULLIF(trim(COALESCE(v_row ->> 'notes', '')), '');
    v_plan_name := NULLIF(trim(COALESCE(v_row ->> 'plan_name', '')), '');

    v_agreed_price_paise := NULL;
    IF NULLIF(trim(COALESCE(v_row ->> 'agreed_price_paise', '')), '') IS NOT NULL THEN
      v_agreed_price_paise := (v_row ->> 'agreed_price_paise')::integer;
      IF v_agreed_price_paise < 0 THEN
        RAISE EXCEPTION 'Negative price is not allowed';
      END IF;
    END IF;

    v_start_date := NULLIF(trim(COALESCE(v_row ->> 'start_date', '')), '')::date;
    v_end_date := NULLIF(trim(COALESCE(v_row ->> 'end_date', '')), '')::date;

    IF v_start_date IS NULL OR v_end_date IS NULL OR v_agreed_price_paise IS NULL THEN
      v_verification_status := 'unverified';
    ELSE
      v_verification_status := COALESCE(
        NULLIF(trim(COALESCE(v_row ->> 'verification_status', '')), ''),
        'verified'
      );
    END IF;

    INSERT INTO public.members (
      gym_id, full_name, phone_e164, email, notes, record_verification_status
    ) VALUES (
      p_gym_id, v_full_name, v_phone, v_email, v_notes, v_verification_status
    )
    RETURNING id INTO v_member_id;

    IF v_plan_name IS NOT NULL OR v_agreed_price_paise IS NOT NULL OR v_end_date IS NOT NULL THEN
      INSERT INTO public.memberships (
        gym_id, member_id, plan_name_snapshot, agreed_price_paise,
        start_date, end_date, status, verification_status
      ) VALUES (
        p_gym_id,
        v_member_id,
        COALESCE(v_plan_name, 'Legacy Register'),
        v_agreed_price_paise,
        v_start_date,
        v_end_date,
        CASE
          WHEN v_end_date IS NOT NULL AND v_end_date < CURRENT_DATE THEN 'expired'
          WHEN v_end_date IS NOT NULL AND v_end_date >= CURRENT_DATE THEN 'active'
          ELSE 'pending_payment'
        END,
        v_verification_status
      );
    END IF;

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object('inserted_count', v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.import_members_csv(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_members_csv(uuid, jsonb) TO authenticated;
