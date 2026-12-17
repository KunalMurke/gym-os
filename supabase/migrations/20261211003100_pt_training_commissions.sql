-- Task 3: Staff, Trainer Assignments, Personal Training, Commissions, Sessions & Coaching Tools
-- Additive, idempotent migration preserving all existing financial, RLS, and tenant isolation rules.

-- 1. Extend trainer_assignments for history, start/end dates, goals, and notes
ALTER TABLE public.trainer_assignments
  ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS end_date date NULL,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS fitness_goal text NULL,
  ADD COLUMN IF NOT EXISTS notes text NULL,
  ADD COLUMN IF NOT EXISTS ended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz NULL;

ALTER TABLE public.trainer_assignments
  DROP CONSTRAINT IF EXISTS uq_trainer_assignments_gym_member_trainer;

DROP INDEX IF EXISTS public.idx_trainer_assignments_one_primary;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trainer_assignments_active_unique
  ON public.trainer_assignments(gym_id, member_id, trainer_user_id)
  WHERE is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trainer_assignments_one_active_primary
  ON public.trainer_assignments(gym_id, member_id)
  WHERE is_active = true AND is_primary = true;

-- 2. Personal Training Packages
CREATE TABLE IF NOT EXISTS public.pt_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  name text NOT NULL,
  package_type text NOT NULL CHECK (package_type IN ('duration', 'session')),
  duration_days integer NULL CHECK (duration_days IS NULL OR duration_days > 0),
  session_count integer NULL CHECK (session_count IS NULL OR session_count > 0),
  validity_days integer NULL CHECK (validity_days IS NULL OR validity_days > 0),
  fee_paise integer NOT NULL CHECK (fee_paise >= 0),
  description text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pt_packages_gym_id UNIQUE (gym_id, id)
);

ALTER TABLE public.pt_packages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view gym pt packages"
  ON public.pt_packages FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = pt_packages.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
        AND gu.invitation_status = 'accepted'
    )
    OR public.is_platform_admin()
  );

CREATE POLICY "Owners and managers can manage pt packages"
  ON public.pt_packages FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_memberships'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

-- 3. Personal Training Agreements
CREATE TABLE IF NOT EXISTS public.pt_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  pt_package_id uuid NULL,
  package_name_snapshot text NOT NULL,
  package_type text NOT NULL CHECK (package_type IN ('duration', 'session')),
  primary_trainer_user_id uuid NOT NULL,
  secondary_trainer_user_ids uuid[] NOT NULL DEFAULT '{}',
  agreed_fee_paise integer NOT NULL CHECK (agreed_fee_paise >= 0),
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date NULL,
  purchased_sessions integer NULL CHECK (purchased_sessions IS NULL OR purchased_sessions > 0),
  completed_sessions integer NOT NULL DEFAULT 0 CHECK (completed_sessions >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('scheduled', 'active', 'expired', 'completed', 'cancelled')),
  commission_rate_override numeric(5,2) NULL CHECK (commission_rate_override IS NULL OR (commission_rate_override >= 0 AND commission_rate_override <= 100)),
  notes text NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pt_agreements_gym_id UNIQUE (gym_id, id),
  CONSTRAINT fk_pt_agreements_member FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_agreements_package FOREIGN KEY (gym_id, pt_package_id) REFERENCES public.pt_packages(gym_id, id) ON DELETE SET NULL,
  CONSTRAINT fk_pt_agreements_trainer FOREIGN KEY (gym_id, primary_trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.pt_agreements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authorized staff can view pt agreements"
  ON public.pt_agreements FOR SELECT TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_memberships')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = pt_agreements.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
        AND gu.invitation_status = 'accepted'
        AND (
          gu.id = pt_agreements.primary_trainer_user_id
          OR gu.id = ANY(pt_agreements.secondary_trainer_user_ids)
        )
    )
    OR public.is_platform_admin()
  );

CREATE POLICY "Authorized staff can manage pt agreements"
  ON public.pt_agreements FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_memberships'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

-- 4. Integrate PT into existing payment_obligations ledger
ALTER TABLE public.payment_obligations
  ADD COLUMN IF NOT EXISTS obligation_type text NOT NULL DEFAULT 'membership' CHECK (obligation_type IN ('membership', 'pt')),
  ADD COLUMN IF NOT EXISTS pt_agreement_id uuid NULL;

ALTER TABLE public.payment_obligations
  ALTER COLUMN membership_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_payment_obligations_pt_agreement'
  ) THEN
    ALTER TABLE public.payment_obligations
      ADD CONSTRAINT fk_payment_obligations_pt_agreement
      FOREIGN KEY (gym_id, pt_agreement_id) REFERENCES public.pt_agreements(gym_id, id) ON DELETE RESTRICT;
  END IF;
END $$;

-- 5. PT Sessions
CREATE TABLE IF NOT EXISTS public.pt_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  pt_agreement_id uuid NOT NULL,
  member_id uuid NOT NULL,
  trainer_user_id uuid NOT NULL,
  session_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'corrected')),
  notes text NULL,
  idempotency_key text NULL,
  corrected_session_id uuid NULL REFERENCES public.pt_sessions(id) ON DELETE SET NULL,
  correction_reason text NULL,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_pt_sessions_agreement FOREIGN KEY (gym_id, pt_agreement_id) REFERENCES public.pt_agreements(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_sessions_member FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_sessions_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pt_sessions_idempotency
  ON public.pt_sessions(gym_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.pt_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners and assigned trainers can view pt sessions"
  ON public.pt_sessions FOR SELECT TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = pt_sessions.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
        AND gu.invitation_status = 'accepted'
        AND gu.id = pt_sessions.trainer_user_id
    )
  );

CREATE POLICY "Owners and assigned trainers can insert pt sessions"
  ON public.pt_sessions FOR INSERT TO authenticated
  WITH CHECK (
    public.has_gym_permission(gym_id, 'manage_memberships')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      JOIN public.pt_agreements pa ON pa.gym_id = pt_sessions.gym_id AND pa.id = pt_sessions.pt_agreement_id
      WHERE gu.gym_id = pt_sessions.gym_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
        AND gu.invitation_status = 'accepted'
        AND (gu.id = pa.primary_trainer_user_id OR gu.id = ANY(pa.secondary_trainer_user_ids))
    )
  );

CREATE POLICY "Owners can update pt sessions for audited corrections"
  ON public.pt_sessions FOR UPDATE TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_memberships'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_memberships'));

-- 6. Trainer Commissions & Payouts
CREATE TABLE IF NOT EXISTS public.trainer_commission_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  trainer_user_id uuid NOT NULL,
  default_rate_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (default_rate_pct >= 0 AND default_rate_pct <= 100),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_trainer_commission_rate UNIQUE (gym_id, trainer_user_id),
  CONSTRAINT fk_tcr_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE CASCADE
);

ALTER TABLE public.trainer_commission_rates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can manage trainer commission rates"
  ON public.trainer_commission_rates FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'manage_staff'))
  WITH CHECK (public.has_gym_permission(gym_id, 'manage_staff'));

CREATE POLICY "Trainers can view own commission rate when permitted"
  ON public.trainer_commission_rates FOR SELECT TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_own_commissions')
    AND EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.id = trainer_commission_rates.trainer_user_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  );

CREATE TABLE IF NOT EXISTS public.pt_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  pt_agreement_id uuid NOT NULL,
  payment_id uuid NULL REFERENCES public.payments(id) ON DELETE SET NULL,
  trainer_user_id uuid NOT NULL,
  commission_rate_pct numeric(5,2) NOT NULL CHECK (commission_rate_pct >= 0 AND commission_rate_pct <= 100),
  base_amount_paise integer NOT NULL,
  commission_amount_paise integer NOT NULL,
  entry_type text NOT NULL DEFAULT 'earned' CHECK (entry_type IN ('earned', 'adjustment')),
  is_secondary_split boolean NOT NULL DEFAULT false,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_pt_commissions_agreement FOREIGN KEY (gym_id, pt_agreement_id) REFERENCES public.pt_agreements(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_pt_commissions_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.pt_commissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can manage pt commissions"
  ON public.pt_commissions FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'view_financials'))
  WITH CHECK (public.has_gym_permission(gym_id, 'view_financials'));

CREATE POLICY "Trainers can view own pt commissions when permitted"
  ON public.pt_commissions FOR SELECT TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_own_commissions')
    AND EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.id = pt_commissions.trainer_user_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  );

CREATE TABLE IF NOT EXISTS public.trainer_commission_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  trainer_user_id uuid NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'direct_upi')),
  payout_date date NOT NULL DEFAULT CURRENT_DATE,
  reference text NULL,
  notes text NULL,
  idempotency_key text NULL,
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'corrected')),
  corrected_payout_id uuid NULL REFERENCES public.trainer_commission_payouts(id) ON DELETE SET NULL,
  correction_reason text NULL,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_tcp_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trainer_commission_payouts_idempotency
  ON public.trainer_commission_payouts(gym_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.trainer_commission_payouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners can manage trainer commission payouts"
  ON public.trainer_commission_payouts FOR ALL TO authenticated
  USING (public.has_gym_permission(gym_id, 'view_financials'))
  WITH CHECK (public.has_gym_permission(gym_id, 'view_financials'));

CREATE POLICY "Trainers can view own commission payouts when permitted"
  ON public.trainer_commission_payouts FOR SELECT TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_own_commissions')
    AND EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.id = trainer_commission_payouts.trainer_user_id
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  );

-- 7. Workout Plans, Diet Plans & Member Progress
CREATE TABLE IF NOT EXISTS public.workout_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NULL,
  trainer_user_id uuid NULL,
  title text NOT NULL,
  goal text NULL,
  content text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  is_template boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_workout_plans_member FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_workout_plans_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE SET NULL
);

ALTER TABLE public.workout_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff and assigned trainers can manage workout plans"
  ON public.workout_plans FOR ALL TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR (
      is_template = true AND EXISTS (
        SELECT 1 FROM public.gym_users gu
        WHERE gu.gym_id = workout_plans.gym_id AND gu.auth_user_id = auth.uid() AND gu.is_active = true AND gu.invitation_status = 'accepted'
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.trainer_assignments ta
      JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
      WHERE ta.gym_id = workout_plans.gym_id
        AND ta.member_id = workout_plans.member_id
        AND ta.is_active = true
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  )
  WITH CHECK (
    public.has_gym_permission(gym_id, 'manage_members')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = workout_plans.gym_id AND gu.auth_user_id = auth.uid() AND gu.is_active = true AND gu.invitation_status = 'accepted'
    )
  );

CREATE TABLE IF NOT EXISTS public.diet_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NULL,
  trainer_user_id uuid NULL,
  title text NOT NULL,
  content text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  is_template boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_diet_plans_member FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_diet_plans_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE SET NULL
);

ALTER TABLE public.diet_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff and assigned trainers can manage diet plans"
  ON public.diet_plans FOR ALL TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR (
      is_template = true AND EXISTS (
        SELECT 1 FROM public.gym_users gu
        WHERE gu.gym_id = diet_plans.gym_id AND gu.auth_user_id = auth.uid() AND gu.is_active = true AND gu.invitation_status = 'accepted'
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.trainer_assignments ta
      JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
      WHERE ta.gym_id = diet_plans.gym_id
        AND ta.member_id = diet_plans.member_id
        AND ta.is_active = true
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  )
  WITH CHECK (
    public.has_gym_permission(gym_id, 'manage_members')
    OR EXISTS (
      SELECT 1 FROM public.gym_users gu
      WHERE gu.gym_id = diet_plans.gym_id AND gu.auth_user_id = auth.uid() AND gu.is_active = true AND gu.invitation_status = 'accepted'
    )
  );

CREATE TABLE IF NOT EXISTS public.member_progress_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  trainer_user_id uuid NULL,
  recorded_date date NOT NULL DEFAULT CURRENT_DATE,
  weight_kg numeric(5,2) NULL,
  waist_cm numeric(5,2) NULL,
  chest_cm numeric(5,2) NULL,
  arms_cm numeric(5,2) NULL,
  thighs_cm numeric(5,2) NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_mpe_member FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_mpe_trainer FOREIGN KEY (gym_id, trainer_user_id) REFERENCES public.gym_users(gym_id, id) ON DELETE SET NULL
);

ALTER TABLE public.member_progress_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners and active assigned trainers can manage member progress"
  ON public.member_progress_entries FOR ALL TO authenticated
  USING (
    public.has_gym_permission(gym_id, 'view_members')
    OR EXISTS (
      SELECT 1 FROM public.trainer_assignments ta
      JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
      WHERE ta.gym_id = member_progress_entries.gym_id
        AND ta.member_id = member_progress_entries.member_id
        AND ta.is_active = true
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  )
  WITH CHECK (
    public.has_gym_permission(gym_id, 'manage_members')
    OR EXISTS (
      SELECT 1 FROM public.trainer_assignments ta
      JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
      WHERE ta.gym_id = member_progress_entries.gym_id
        AND ta.member_id = member_progress_entries.member_id
        AND ta.is_active = true
        AND gu.auth_user_id = auth.uid()
        AND gu.is_active = true
    )
  );

-- 8. Update get_trainer_assigned_members to respect is_active = true and view_trainer_member_phones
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_can_view_phones boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_can_view_phones := COALESCE(public.has_gym_permission(p_gym_id, 'view_trainer_member_phones'), false);

  RETURN QUERY
  SELECT
    m.id AS member_id,
    m.full_name,
    CASE WHEN v_can_view_phones THEN m.phone_e164 ELSE NULL END AS phone_e164,
    m.is_archived,
    COALESCE(ta.notes, m.notes) AS notes,
    ta.is_primary,
    mp.name AS plan_name,
    mem.status AS membership_status,
    mem.end_date AS membership_end_date
  FROM public.trainer_assignments ta
  JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
  JOIN public.members m ON m.gym_id = ta.gym_id AND m.id = ta.member_id
  LEFT JOIN LATERAL (
    SELECT ms.plan_id, ms.status, ms.end_date
    FROM public.memberships ms
    WHERE ms.gym_id = m.gym_id AND ms.member_id = m.id
    ORDER BY ms.end_date DESC NULLS LAST, ms.created_at DESC
    LIMIT 1
  ) mem ON true
  LEFT JOIN public.membership_plans mp ON mp.id = mem.plan_id
  WHERE ta.gym_id = p_gym_id
    AND ta.is_active = true
    AND gu.auth_user_id = auth.uid()
    AND gu.is_active = true
    AND gu.invitation_status = 'accepted'
  ORDER BY ta.is_primary DESC, m.full_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_trainer_assigned_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trainer_assigned_members(uuid) TO authenticated;

-- 9. Transactional PT Commission Trigger on confirmed payments
CREATE OR REPLACE FUNCTION public.handle_pt_payment_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ob public.payment_obligations%ROWTYPE;
  v_ag public.pt_agreements%ROWTYPE;
  v_default_rate numeric(5,2);
  v_rate numeric(5,2);
  v_comm integer;
BEGIN
  IF NEW.obligation_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ob
  FROM public.payment_obligations
  WHERE id = NEW.obligation_id AND gym_id = NEW.gym_id;

  IF NOT FOUND OR v_ob.obligation_type <> 'pt' OR v_ob.pt_agreement_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ag
  FROM public.pt_agreements
  WHERE id = v_ob.pt_agreement_id AND gym_id = NEW.gym_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT default_rate_pct INTO v_default_rate
  FROM public.trainer_commission_rates
  WHERE gym_id = NEW.gym_id AND trainer_user_id = v_ag.primary_trainer_user_id;

  v_rate := COALESCE(v_ag.commission_rate_override, v_default_rate, 0);
  v_comm := ROUND(NEW.amount_paise * v_rate / 100.0)::integer;

  IF NEW.entry_type = 'payment' THEN
    INSERT INTO public.pt_commissions (
      gym_id, pt_agreement_id, payment_id, trainer_user_id,
      commission_rate_pct, base_amount_paise, commission_amount_paise,
      entry_type, is_secondary_split, notes
    ) VALUES (
      NEW.gym_id, v_ag.id, NEW.id, v_ag.primary_trainer_user_id,
      v_rate, NEW.amount_paise, v_comm,
      'earned', false, 'Auto-accrued from confirmed PT payment'
    );
  ELSIF NEW.entry_type IN ('refund', 'correction') THEN
    INSERT INTO public.pt_commissions (
      gym_id, pt_agreement_id, payment_id, trainer_user_id,
      commission_rate_pct, base_amount_paise, commission_amount_paise,
      entry_type, is_secondary_split, notes
    ) VALUES (
      NEW.gym_id, v_ag.id, NEW.id, v_ag.primary_trainer_user_id,
      v_rate, -NEW.amount_paise, -v_comm,
      'adjustment', false, 'Auto-adjusted from PT ' || NEW.entry_type
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_pt_commission ON public.payments;
CREATE TRIGGER trg_payments_pt_commission
  AFTER INSERT ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_pt_payment_commission();

-- 10. Server-side PT session limit enforcement & atomic counter
CREATE OR REPLACE FUNCTION public.enforce_pt_session_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ag public.pt_agreements%ROWTYPE;
  v_next_completed integer;
BEGIN
  IF NEW.status <> 'completed' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ag
  FROM public.pt_agreements
  WHERE id = NEW.pt_agreement_id AND gym_id = NEW.gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PT agreement not found';
  END IF;

  IF v_ag.status <> 'active' THEN
    RAISE EXCEPTION 'PT agreement is not active (status: %)', v_ag.status;
  END IF;

  IF v_ag.package_type = 'session' AND v_ag.purchased_sessions IS NOT NULL AND v_ag.completed_sessions >= v_ag.purchased_sessions THEN
    RAISE EXCEPTION 'PT session limit reached (% / %)', v_ag.completed_sessions, v_ag.purchased_sessions;
  END IF;

  v_next_completed := v_ag.completed_sessions + 1;

  UPDATE public.pt_agreements
  SET
    completed_sessions = v_next_completed,
    status = CASE
      WHEN v_ag.package_type = 'session' AND v_ag.purchased_sessions IS NOT NULL AND v_next_completed >= v_ag.purchased_sessions
      THEN 'completed'
      ELSE v_ag.status
    END,
    updated_at = now()
  WHERE id = v_ag.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pt_sessions_before_insert ON public.pt_sessions;
CREATE TRIGGER trg_pt_sessions_before_insert
  BEFORE INSERT ON public.pt_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_pt_session_limit();

-- 11. Integration Risk Hardening
-- (a) payment_submissions.membership_id is already nullable; payments links via obligation_id

-- (b) Refunds/corrections mirror original payment's commission rate & trainer attribution
CREATE OR REPLACE FUNCTION public.handle_pt_payment_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ob public.payment_obligations%ROWTYPE;
  v_ag public.pt_agreements%ROWTYPE;
  v_default_rate numeric(5,2);
  v_rate numeric(5,2);
  v_comm integer;
  v_orig record;
  v_mirrored boolean := false;
BEGIN
  IF NEW.obligation_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ob
  FROM public.payment_obligations
  WHERE id = NEW.obligation_id AND gym_id = NEW.gym_id;

  IF NOT FOUND OR v_ob.obligation_type <> 'pt' OR v_ob.pt_agreement_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ag
  FROM public.pt_agreements
  WHERE id = v_ob.pt_agreement_id AND gym_id = NEW.gym_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.entry_type = 'payment' THEN
    SELECT default_rate_pct INTO v_default_rate
    FROM public.trainer_commission_rates
    WHERE gym_id = NEW.gym_id AND trainer_user_id = v_ag.primary_trainer_user_id;

    v_rate := COALESCE(v_ag.commission_rate_override, v_default_rate, 0);
    v_comm := ROUND(NEW.amount_paise * v_rate / 100.0)::integer;

    INSERT INTO public.pt_commissions (
      gym_id, pt_agreement_id, payment_id, trainer_user_id,
      commission_rate_pct, base_amount_paise, commission_amount_paise,
      entry_type, is_secondary_split, notes
    ) VALUES (
      NEW.gym_id, v_ag.id, NEW.id, v_ag.primary_trainer_user_id,
      v_rate, NEW.amount_paise, v_comm,
      'earned', false, 'Auto-accrued from confirmed PT payment'
    );
  ELSIF NEW.entry_type IN ('refund', 'correction') THEN
    -- Mirror original payment's trainer attribution & rate snapshot if available
    FOR v_orig IN
      SELECT trainer_user_id, commission_rate_pct, is_secondary_split
      FROM public.pt_commissions
      WHERE gym_id = NEW.gym_id
        AND pt_agreement_id = v_ag.id
        AND entry_type = 'earned'
        AND (NEW.related_payment_id IS NULL OR payment_id = NEW.related_payment_id)
      ORDER BY created_at DESC
      LIMIT 1
    LOOP
      v_mirrored := true;
      v_comm := ROUND(NEW.amount_paise * v_orig.commission_rate_pct / 100.0)::integer;
      INSERT INTO public.pt_commissions (
        gym_id, pt_agreement_id, payment_id, trainer_user_id,
        commission_rate_pct, base_amount_paise, commission_amount_paise,
        entry_type, is_secondary_split, notes
      ) VALUES (
        NEW.gym_id, v_ag.id, NEW.id, v_orig.trainer_user_id,
        v_orig.commission_rate_pct, -NEW.amount_paise, -v_comm,
        'adjustment', v_orig.is_secondary_split, 'Auto-adjusted from PT ' || NEW.entry_type
      );
    END LOOP;

    IF NOT v_mirrored THEN
      SELECT default_rate_pct INTO v_default_rate
      FROM public.trainer_commission_rates
      WHERE gym_id = NEW.gym_id AND trainer_user_id = v_ag.primary_trainer_user_id;

      v_rate := COALESCE(v_ag.commission_rate_override, v_default_rate, 0);
      v_comm := ROUND(NEW.amount_paise * v_rate / 100.0)::integer;

      INSERT INTO public.pt_commissions (
        gym_id, pt_agreement_id, payment_id, trainer_user_id,
        commission_rate_pct, base_amount_paise, commission_amount_paise,
        entry_type, is_secondary_split, notes
      ) VALUES (
        NEW.gym_id, v_ag.id, NEW.id, v_ag.primary_trainer_user_id,
        v_rate, -NEW.amount_paise, -v_comm,
        'adjustment', false, 'Auto-adjusted from PT ' || NEW.entry_type
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- (c) Atomic session correction trigger
CREATE OR REPLACE FUNCTION public.handle_pt_session_correction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'completed' AND NEW.status = 'corrected' THEN
    UPDATE public.pt_agreements
    SET
      completed_sessions = GREATEST(0, completed_sessions - 1),
      status = CASE WHEN status = 'completed' THEN 'active' ELSE status END,
      updated_at = now()
    WHERE id = NEW.pt_agreement_id AND gym_id = NEW.gym_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pt_sessions_after_update ON public.pt_sessions;
CREATE TRIGGER trg_pt_sessions_after_update
  AFTER UPDATE ON public.pt_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_pt_session_correction();

-- (d) Prevent commission payouts exceeding payable balance
CREATE OR REPLACE FUNCTION public.enforce_commission_payout_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_earned integer;
  v_paid integer;
  v_payable integer;
BEGIN
  IF NEW.status <> 'paid' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(commission_amount_paise), 0) INTO v_earned
  FROM public.pt_commissions
  WHERE gym_id = NEW.gym_id AND trainer_user_id = NEW.trainer_user_id;

  SELECT COALESCE(SUM(amount_paise), 0) INTO v_paid
  FROM public.trainer_commission_payouts
  WHERE gym_id = NEW.gym_id AND trainer_user_id = NEW.trainer_user_id AND status = 'paid';

  v_payable := v_earned - v_paid;

  IF NEW.amount_paise > v_payable AND COALESCE(NEW.notes, '') NOT ILIKE '%[AUDITED_ADJUSTMENT]%' THEN
    RAISE EXCEPTION 'Payout (% paise) exceeds payable commission balance (% paise)', NEW.amount_paise, v_payable;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trainer_commission_payouts_before_insert ON public.trainer_commission_payouts;
CREATE TRIGGER trg_trainer_commission_payouts_before_insert
  BEFORE INSERT ON public.trainer_commission_payouts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_commission_payout_balance();

-- (e) Enforce assignment start/end dates in get_trainer_assigned_members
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_can_view_phones boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_can_view_phones := COALESCE(public.has_gym_permission(p_gym_id, 'view_trainer_member_phones'), false);

  RETURN QUERY
  SELECT
    m.id AS member_id,
    m.full_name,
    CASE WHEN v_can_view_phones THEN m.phone_e164 ELSE NULL END AS phone_e164,
    m.is_archived,
    COALESCE(ta.notes, m.notes) AS notes,
    ta.is_primary,
    mp.name AS plan_name,
    mem.status AS membership_status,
    mem.end_date AS membership_end_date
  FROM public.trainer_assignments ta
  JOIN public.gym_users gu ON gu.id = ta.trainer_user_id
  JOIN public.members m ON m.gym_id = ta.gym_id AND m.id = ta.member_id
  LEFT JOIN LATERAL (
    SELECT ms.plan_id, ms.status, ms.end_date
    FROM public.memberships ms
    WHERE ms.gym_id = m.gym_id AND ms.member_id = m.id
    ORDER BY ms.end_date DESC NULLS LAST, ms.created_at DESC
    LIMIT 1
  ) mem ON true
  LEFT JOIN public.membership_plans mp ON mp.id = mem.plan_id
  WHERE ta.gym_id = p_gym_id
    AND ta.is_active = true
    AND ta.start_date <= CURRENT_DATE
    AND (ta.end_date IS NULL OR ta.end_date >= CURRENT_DATE)
    AND gu.auth_user_id = auth.uid()
    AND gu.is_active = true
    AND gu.invitation_status = 'accepted'
  ORDER BY ta.is_primary DESC, m.full_name ASC;
END;
$$;

-- (f) Prevent destructive gym deletion when PT or commission records exist
CREATE OR REPLACE FUNCTION public.prevent_gym_delete_with_pt_records()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.pt_agreements WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.pt_commissions WHERE gym_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.trainer_commission_payouts WHERE gym_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete gym with PT or commission records until PT backup/restore is enabled';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_gyms_prevent_pt_delete ON public.gyms;
CREATE TRIGGER trg_gyms_prevent_pt_delete
  BEFORE DELETE ON public.gyms
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_gym_delete_with_pt_records();
