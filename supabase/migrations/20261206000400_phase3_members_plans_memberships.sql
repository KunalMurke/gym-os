-- Phase 3: membership_plans, members, memberships (additive migration)

-- 1. Membership Plans
CREATE TABLE IF NOT EXISTS public.membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  duration_value integer NOT NULL CHECK (duration_value > 0),
  duration_unit text NOT NULL CHECK (duration_unit IN ('days', 'months', 'years')),
  default_price_paise integer NOT NULL CHECK (default_price_paise >= 0),
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_membership_plans_id_gym UNIQUE (id, gym_id)
);

CREATE INDEX IF NOT EXISTS idx_membership_plans_gym_id ON public.membership_plans(gym_id);

CREATE TRIGGER trg_membership_plans_updated_at
  BEFORE UPDATE ON public.membership_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Members
CREATE TABLE IF NOT EXISTS public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) > 0),
  phone_e164 text,
  email text,
  notes text,
  joining_date date,
  record_verification_status text NOT NULL DEFAULT 'verified'
    CHECK (record_verification_status IN ('verified', 'unverified', 'needs_review')),
  whatsapp_opt_in boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_members_id_gym UNIQUE (id, gym_id)
);

CREATE INDEX IF NOT EXISTS idx_members_gym_id ON public.members(gym_id);
CREATE INDEX IF NOT EXISTS idx_members_gym_phone ON public.members(gym_id, phone_e164);
CREATE INDEX IF NOT EXISTS idx_members_gym_archived ON public.members(gym_id, is_archived);

CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Memberships (immutable agreement snapshot + composite same-gym FKs)
CREATE TABLE IF NOT EXISTS public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  plan_id uuid,
  plan_name_snapshot text NOT NULL CHECK (char_length(trim(plan_name_snapshot)) > 0),
  duration_value_snapshot integer CHECK (duration_value_snapshot IS NULL OR duration_value_snapshot > 0),
  duration_unit_snapshot text CHECK (duration_unit_snapshot IS NULL OR duration_unit_snapshot IN ('days', 'months', 'years')),
  agreed_price_paise integer CHECK (agreed_price_paise IS NULL OR agreed_price_paise >= 0),
  price_override_reason text,
  start_date date,
  end_date date,
  renewed_from_membership_id uuid REFERENCES public.memberships(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('active', 'expired', 'pending_payment', 'cancelled')),
  verification_status text NOT NULL DEFAULT 'verified'
    CHECK (verification_status IN ('verified', 'unverified', 'needs_review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_memberships_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE CASCADE,
  CONSTRAINT fk_memberships_plan_same_gym
    FOREIGN KEY (plan_id, gym_id) REFERENCES public.membership_plans(id, gym_id) ON DELETE RESTRICT,
  CONSTRAINT chk_memberships_dates
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_memberships_gym_member ON public.memberships(gym_id, member_id);
CREATE INDEX IF NOT EXISTS idx_memberships_gym_status ON public.memberships(gym_id, status);
CREATE INDEX IF NOT EXISTS idx_memberships_gym_end_date ON public.memberships(gym_id, end_date);

CREATE TRIGGER trg_memberships_updated_at
  BEFORE UPDATE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
