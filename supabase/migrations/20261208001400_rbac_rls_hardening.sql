-- Additive RBAC RLS Hardening, Support Access Enforcement, Trainer Financial Isolation,
-- Staff Self-Escalation Prevention, and Enhanced Payment Submission Review

-- 1. Support Access Helper (owner-approved, active, non-expired, non-revoked)
CREATE OR REPLACE FUNCTION public.has_active_support_access(p_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_platform_admin()
    AND EXISTS (
      SELECT 1
      FROM public.support_access_grants sag
      WHERE sag.gym_id = p_gym_id
        AND sag.status = 'active'
        AND sag.revoked_at IS NULL
        AND (sag.expires_at IS NULL OR sag.expires_at > now())
    );
$$;

REVOKE ALL ON FUNCTION public.has_active_support_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_active_support_access(uuid) TO authenticated;

-- 2. Update is_gym_owner to enforce active gym status (blocks suspended gyms)
CREATE OR REPLACE FUNCTION public.is_gym_owner(target_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gym_users gu
    JOIN public.gyms g ON g.id = gu.gym_id
    WHERE gu.gym_id = target_gym_id
      AND gu.auth_user_id = auth.uid()
      AND gu.role = 'owner'
      AND gu.is_active = true
      AND gu.invitation_status = 'accepted'
      AND g.status = 'active'
  );
$$;

-- 3. Least-privilege grants for new RBAC tables & columns
GRANT SELECT, INSERT, UPDATE ON TABLE public.gyms TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.gym_users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trainer_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.support_access_grants TO authenticated;
GRANT SELECT ON TABLE public.platform_admins TO authenticated;

-- 4. Prevent staff from escalating their own role, permissions, or active status
CREATE OR REPLACE FUNCTION public.prevent_staff_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow service_role or postgres migrations
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only an active owner of this gym can change role, permissions, is_active, or invitation_status
  IF NOT public.is_gym_owner(OLD.gym_id) THEN
    RAISE EXCEPTION 'Only an active gym owner can modify staff access or permissions';
  END IF;

  -- Prevent demoting oneself if owner
  IF OLD.auth_user_id = auth.uid() AND NEW.role <> OLD.role THEN
    RAISE EXCEPTION 'Owners cannot change their own role';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_staff_self_escalation ON public.gym_users;
CREATE TRIGGER trg_prevent_staff_self_escalation
  BEFORE UPDATE ON public.gym_users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_staff_self_escalation();

-- 5. Update gyms RLS policies (Super Admin + Active Staff + Owner)
DROP POLICY IF EXISTS gyms_select_owner ON public.gyms;
DROP POLICY IF EXISTS gyms_update_owner ON public.gyms;

CREATE POLICY gyms_select_authorized
  ON public.gyms
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = gyms.id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
        AND gu.invitation_status = 'accepted'
    )
  );

CREATE POLICY gyms_insert_super_admin
  ON public.gyms
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_admin());

CREATE POLICY gyms_update_authorized
  ON public.gyms
  FOR UPDATE
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_gym_owner(id)
  )
  WITH CHECK (
    public.is_platform_admin()
    OR public.is_gym_owner(id)
  );

-- 6. Update gym_users RLS policies (Owners manage staff; staff see own row; support read-only)
DROP POLICY IF EXISTS gym_users_select_self ON public.gym_users;

CREATE POLICY gym_users_select_authorized
  ON public.gym_users
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    OR public.is_gym_owner(gym_id)
    OR public.has_active_support_access(gym_id)
  );

CREATE POLICY gym_users_update_owner
  ON public.gym_users
  FOR UPDATE
  TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- 7. Update Operational Tables RLS (Managers with permission; Trainers strictly excluded from financials)
-- Membership Plans (no trainer access)
DROP POLICY IF EXISTS membership_plans_select_owner ON public.membership_plans;
DROP POLICY IF EXISTS membership_plans_insert_owner ON public.membership_plans;
DROP POLICY IF EXISTS membership_plans_update_owner ON public.membership_plans;

CREATE POLICY membership_plans_select_authorized
  ON public.membership_plans
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_memberships')
    OR public.has_active_support_access(gym_id)
  );

CREATE POLICY membership_plans_insert_authorized
  ON public.membership_plans
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

CREATE POLICY membership_plans_update_authorized
  ON public.membership_plans
  FOR UPDATE
  TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_memberships'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

-- Members (Trainers use get_trainer_assigned_members RPC, not direct table SELECT)
DROP POLICY IF EXISTS members_select_owner ON public.members;
DROP POLICY IF EXISTS members_insert_owner ON public.members;
DROP POLICY IF EXISTS members_update_owner ON public.members;

CREATE POLICY members_select_authorized
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR public.has_active_support_access(gym_id)
  );

CREATE POLICY members_insert_authorized
  ON public.members
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_members'));

CREATE POLICY members_update_authorized
  ON public.members
  FOR UPDATE
  TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_members'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_members'));

-- Memberships (contains agreed_price_paise -> NO trainer access)
DROP POLICY IF EXISTS memberships_select_owner ON public.memberships;
DROP POLICY IF EXISTS memberships_insert_owner ON public.memberships;
DROP POLICY IF EXISTS memberships_update_owner ON public.memberships;

CREATE POLICY memberships_select_authorized
  ON public.memberships
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_memberships')
    OR public.has_active_support_access(gym_id)
  );

CREATE POLICY memberships_insert_authorized
  ON public.memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

CREATE POLICY memberships_update_authorized
  ON public.memberships
  FOR UPDATE
  TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_memberships'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

-- Financial Tables (NO trainer access; Managers only if record_payments or view_reports)
DROP POLICY IF EXISTS payment_obligations_select_owner ON public.payment_obligations;
CREATE POLICY payment_obligations_select_authorized
  ON public.payment_obligations
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'record_payments')
    OR public.has_gym_permission(gym_id, 'view_reports')
    OR public.has_active_support_access(gym_id)
  );

DROP POLICY IF EXISTS payments_select_owner ON public.payments;
CREATE POLICY payments_select_authorized
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'record_payments')
    OR public.has_gym_permission(gym_id, 'view_reports')
    OR public.has_active_support_access(gym_id)
  );

DROP POLICY IF EXISTS audit_logs_select_owner ON public.audit_logs;
CREATE POLICY audit_logs_select_authorized
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_gym_owner(gym_id)
    OR public.has_active_support_access(gym_id)
  );

-- 8. Message Templates: explicit financial flag for trainer restriction
ALTER TABLE public.message_templates
  ADD COLUMN IF NOT EXISTS is_financial boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS message_templates_owner_all ON public.message_templates;

CREATE POLICY message_templates_select_authorized
  ON public.message_templates
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'send_whatsapp')
    OR (
      public.has_gym_permission(gym_id, 'send_non_financial_whatsapp')
      AND is_financial = false
      AND template_key NOT ILIKE '%payment%'
      AND template_key NOT ILIKE '%due%'
      AND template_key NOT ILIKE '%receipt%'
      AND template_key NOT ILIKE '%renewal%'
    )
    OR public.has_active_support_access(gym_id)
  );

CREATE POLICY message_templates_manage_owner
  ON public.message_templates
  FOR ALL
  TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));

-- 9. Enhanced review_payment_submission (balance revalidation, reconciliation on rejection, audit log)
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

  -- Prevent self-approval by non-owners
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

    -- If linked to an obligation and money was already collected, create a reconciliation task
    IF v_sub.obligation_id IS NOT NULL THEN
      SELECT * INTO v_ob FROM public.payment_obligations WHERE id = v_sub.obligation_id;
      IF FOUND THEN
        v_remaining := GREATEST(0, v_ob.total_amount_paise - v_ob.amount_paid_paise);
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

  -- Revalidate current outstanding balance if obligation_id is present
  IF v_sub.obligation_id IS NOT NULL THEN
    SELECT * INTO v_ob
    FROM public.payment_obligations
    WHERE id = v_sub.obligation_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked payment obligation not found';
    END IF;

    v_remaining := GREATEST(0, v_ob.total_amount_paise - v_ob.amount_paid_paise);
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
          WHEN v_new_paid >= total_amount_paise THEN 'paid'
          ELSE 'partially_paid'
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
