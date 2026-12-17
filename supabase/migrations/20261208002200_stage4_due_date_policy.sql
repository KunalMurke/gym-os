-- Stage 4: Gym-level default due-date policy & audited obligation due-date override RPC
ALTER TABLE public.gym_settings
  ADD COLUMN IF NOT EXISTS default_due_days_from_start integer NOT NULL DEFAULT 7
    CHECK (default_due_days_from_start >= 0 AND default_due_days_from_start <= 365);

CREATE OR REPLACE FUNCTION public.update_obligation_due_date(
  p_gym_id uuid,
  p_obligation_id uuid,
  p_due_date date,
  p_reason text DEFAULT 'Due date updated'
)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ob public.payment_obligations%ROWTYPE;
BEGIN
  IF NOT public.has_gym_permission(p_gym_id, 'record_payments') THEN
    RAISE EXCEPTION 'Forbidden: insufficient permissions to update due date';
  END IF;

  SELECT * INTO v_ob
  FROM public.payment_obligations
  WHERE id = p_obligation_id AND gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment obligation not found';
  END IF;

  UPDATE public.payment_obligations
  SET due_date = p_due_date
  WHERE id = p_obligation_id;

  INSERT INTO public.audit_logs (
    gym_id, actor_user_id, entity_type, entity_id, action, reason, metadata_json
  ) VALUES (
    p_gym_id, auth.uid(), 'payment_obligation', p_obligation_id, 'due_date_updated',
    COALESCE(NULLIF(trim(p_reason), ''), 'Due date updated'),
    jsonb_build_object('old_due_date', v_ob.due_date, 'new_due_date', p_due_date)
  );

  RETURN p_due_date;
END;
$$;

REVOKE ALL ON FUNCTION public.update_obligation_due_date(uuid, uuid, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_obligation_due_date(uuid, uuid, date, text) TO authenticated;
