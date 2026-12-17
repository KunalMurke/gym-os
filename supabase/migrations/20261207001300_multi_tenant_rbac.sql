-- Checkpoint A: Multi-Tenant Role-Based Access Control (RBAC),
-- Platform Super Admin, Trainer Assignments, Payment Submissions,
-- and Owner-Approved Support Access.

-- 1. Platform Super Admins (server-controlled, never client-assignable)
CREATE TABLE IF NOT EXISTS public.platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Platform admins can read own record"
  ON public.platform_admins
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid() AND is_active = true);

CREATE TRIGGER trg_platform_admins_updated_at
  BEFORE UPDATE ON public.platform_admins
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Extend gyms with status & suspension metadata
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended')),
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_reason text;

-- 3. Extend gym_users for multi-role staff & per-user permissions
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.gym_users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';
  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.gym_users DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END;
$$;

ALTER TABLE public.gym_users
  ADD CONSTRAINT gym_users_role_check CHECK (role IN ('owner', 'manager', 'trainer')),
  ADD COLUMN IF NOT EXISTS invitation_status text NOT NULL DEFAULT 'accepted'
    CHECK (invitation_status IN ('pending', 'accepted', 'revoked')),
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invited_email text,
  ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_gym_users_gym_id_id'
  ) THEN
    ALTER TABLE public.gym_users ADD CONSTRAINT uq_gym_users_gym_id_id UNIQUE (gym_id, id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_members_gym_id_id'
  ) THEN
    ALTER TABLE public.members ADD CONSTRAINT uq_members_gym_id_id UNIQUE (gym_id, id);
  END IF;
END;
$$;

-- 4. Central server-side authorization helpers
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.auth_user_id = auth.uid()
      AND pa.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_gym_active(p_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gyms g
    WHERE g.id = p_gym_id
      AND g.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_gym_permission(p_gym_id uuid, p_permission text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_perms jsonb;
  v_gym_active boolean;
BEGIN
  SELECT g.status = 'active' INTO v_gym_active
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  IF NOT COALESCE(v_gym_active, false) THEN
    RETURN false;
  END IF;

  SELECT gu.role, gu.permissions
  INTO v_role, v_perms
  FROM public.gym_users gu
  WHERE gu.gym_id = p_gym_id
    AND gu.auth_user_id = auth.uid()
    AND gu.is_active = true
    AND gu.invitation_status = 'accepted'
  LIMIT 1;

  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  IF v_role = 'owner' THEN
    RETURN true;
  END IF;

  -- Explicit per-user override takes precedence
  IF v_perms ? p_permission THEN
    RETURN COALESCE((v_perms ->> p_permission)::boolean, false);
  END IF;

  -- Role-based defaults
  IF v_role = 'manager' THEN
    RETURN p_permission IN (
      'view_members',
      'manage_members',
      'view_memberships',
      'manage_memberships',
      'record_payments',
      'view_inbox',
      'send_whatsapp',
      'view_reports'
    );
  END IF;

  IF v_role = 'trainer' THEN
    -- Trainers NEVER get financial permissions by default
    RETURN p_permission IN (
      'view_assigned_members',
      'send_non_financial_whatsapp'
    );
  END IF;

  RETURN false;
END;
$$;

-- 5. Trainer-Member Assignments (same-gym composite FKs)
CREATE TABLE IF NOT EXISTS public.trainer_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  trainer_user_id uuid NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_trainer_assignments_member
    FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_trainer_assignments_trainer
    FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT uq_trainer_assignments_gym_member_trainer UNIQUE (gym_id, member_id, trainer_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trainer_assignments_one_primary
  ON public.trainer_assignments(gym_id, member_id)
  WHERE is_primary = true;

ALTER TABLE public.trainer_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff with member access can view trainer assignments"
  ON public.trainer_assignments
  FOR SELECT
  TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.id = trainer_user_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  );

CREATE POLICY "Owners and managers can manage trainer assignments"
  ON public.trainer_assignments
  FOR ALL
  TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_members'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_members'));

-- 6. Staff Payment Submissions (Manager submits -> Owner approves/rejects)
CREATE TABLE IF NOT EXISTS public.payment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid REFERENCES public.memberships(id) ON DELETE SET NULL,
  obligation_id uuid REFERENCES public.payment_obligations(id) ON DELETE SET NULL,
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'other')),
  reference_code text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  approved_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_payment_submissions_member
    FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_submissions_gym_status
  ON public.payment_submissions(gym_id, status);

ALTER TABLE public.payment_submissions ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER trg_payment_submissions_updated_at
  BEFORE UPDATE ON public.payment_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "Owners and managers can view payment submissions"
  ON public.payment_submissions
  FOR SELECT
  TO authenticated
  USING (public.has_gym_permission(gym_id, 'record_payments'));

CREATE POLICY "Owners and managers can submit payments"
  ON public.payment_submissions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_gym_permission(gym_id, 'record_payments')
    AND submitted_by = auth.uid()
  );

CREATE POLICY "Only owners can review payment submissions"
  ON public.payment_submissions
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = payment_submissions.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.role = 'owner'
        AND gu.is_active = true
    )
  );

-- 7. Support Access Grants (Owner-approved, read-only, 24h max, revocable)
CREATE TABLE IF NOT EXISTS public.support_access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'revoked', 'expired', 'denied')),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.support_access_grants ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER trg_support_access_grants_updated_at
  BEFORE UPDATE ON public.support_access_grants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "Platform admins can request and view support access"
  ON public.support_access_grants
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY "Platform admins can insert support access requests"
  ON public.support_access_grants
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_admin() AND requested_by = auth.uid());

CREATE POLICY "Gym owners can view and manage support access for their gym"
  ON public.support_access_grants
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = support_access_grants.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.role = 'owner'
        AND gu.is_active = true
    )
  );

-- 8. Trainer-safe non-financial RPC (never returns prices, fees, balances, or payments)
CREATE OR REPLACE FUNCTION public.get_trainer_assigned_members(p_gym_id uuid)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  phone_e164 text,
  is_archived boolean,
  notes text,
  is_primary boolean,
  plan_name text,
  membership_status text,
  membership_end_date date
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.id AS member_id,
    m.full_name,
    m.phone_e164,
    m.is_archived,
    m.notes,
    ta.is_primary,
    mp.name AS plan_name,
    ms.status AS membership_status,
    ms.end_date AS membership_end_date
  FROM public.trainer_assignments ta
  JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
  JOIN public.members m ON m.id = ta.member_id AND m.gym_id = ta.gym_id
  LEFT JOIN LATERAL (
    SELECT ms2.plan_id, ms2.status, ms2.end_date
    FROM public.memberships ms2
    WHERE ms2.member_id = m.id AND ms2.gym_id = m.gym_id
    ORDER BY ms2.end_date DESC
    LIMIT 1
  ) ms ON true
  LEFT JOIN public.membership_plans mp ON mp.id = ms.plan_id
  WHERE ta.gym_id = p_gym_id
    AND gu.auth_user_id = auth.uid()
    AND gu.is_active = true
    AND gu.invitation_status = 'accepted'
    AND public.is_gym_active(p_gym_id);
$$;

-- 9. Transactional Owner Approval / Rejection of Staff Payment Submissions
CREATE OR REPLACE FUNCTION public.review_payment_submission(
  p_submission_id uuid,
  p_action text,
  p_rejection_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.payment_submissions%ROWTYPE;
  v_is_owner boolean;
  v_payment_id uuid;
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

  SELECT EXISTS (
    SELECT 1 FROM public.gym_users gu
    WHERE gu.gym_id = v_sub.gym_id
      AND gu.auth_user_id = auth.uid()
      AND gu.role = 'owner'
      AND gu.is_active = true
  ) INTO v_is_owner;

  IF NOT v_is_owner THEN
    RAISE EXCEPTION 'Only the gym owner can review payment submissions';
  END IF;

  IF p_action = 'reject' THEN
    UPDATE public.payment_submissions
    SET status = 'rejected',
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        rejection_reason = p_rejection_reason
    WHERE id = p_submission_id;
    RETURN NULL;
  END IF;

  -- Approve: create confirmed payment record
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

  UPDATE public.payment_submissions
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      approved_payment_id = v_payment_id
  WHERE id = p_submission_id;

  RETURN v_payment_id;
END;
$$;
