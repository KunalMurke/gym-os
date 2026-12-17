-- Phase 4: Append-only financial ledger, payment obligations, and audit logs

-- Ensure memberships has composite unique key for same-gym FK from payment_obligations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_memberships_id_gym'
  ) THEN
    ALTER TABLE public.memberships ADD CONSTRAINT uq_memberships_id_gym UNIQUE (id, gym_id);
  END IF;
END $$;

-- 1. Payment Obligations (1:1 per membership agreement)
CREATE TABLE IF NOT EXISTS public.payment_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid NOT NULL UNIQUE,
  total_due_paise integer NOT NULL CHECK (total_due_paise >= 0),
  amount_paid_paise integer NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  balance_paise integer GENERATED ALWAYS AS (total_due_paise - amount_paid_paise) STORED,
  due_date date,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'partial', 'paid', 'overdue', 'void')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payment_obligations_id_gym UNIQUE (id, gym_id),
  CONSTRAINT chk_obligation_no_overpay CHECK (amount_paid_paise <= total_due_paise),
  CONSTRAINT fk_obligations_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE CASCADE,
  CONSTRAINT fk_obligations_membership_same_gym
    FOREIGN KEY (membership_id, gym_id) REFERENCES public.memberships(id, gym_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_obligations_gym_status
  ON public.payment_obligations(gym_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_obligations_gym_member
  ON public.payment_obligations(gym_id, member_id);

CREATE TRIGGER trg_payment_obligations_updated_at
  BEFORE UPDATE ON public.payment_obligations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Payments (Strictly append-only ledger)
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  obligation_id uuid NOT NULL,
  receipt_number text NOT NULL UNIQUE,
  entry_type text NOT NULL CHECK (entry_type IN ('payment', 'refund', 'correction')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  method text NOT NULL CHECK (method IN ('cash', 'upi_direct', 'adjustment')),
  upi_confirmed boolean NOT NULL DEFAULT false,
  external_reference text,
  notes text,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  related_payment_id uuid REFERENCES public.payments(id) ON DELETE RESTRICT,
  reversal_reason text,
  idempotency_key text NOT NULL,
  payload_hash text NOT NULL,
  remaining_balance_after_paise integer NOT NULL CHECK (remaining_balance_after_paise >= 0),
  recorded_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payments_gym_idempotency UNIQUE (gym_id, idempotency_key),
  CONSTRAINT fk_payments_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_obligation_same_gym
    FOREIGN KEY (obligation_id, gym_id) REFERENCES public.payment_obligations(id, gym_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_single_reversal
  ON public.payments(related_payment_id)
  WHERE related_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_gym_created
  ON public.payments(gym_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_gym_member
  ON public.payments(gym_id, member_id);

-- 3. Financial & Operational Audit Logs (Append-only)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  reason text,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_gym_created
  ON public.audit_logs(gym_id, created_at DESC);
