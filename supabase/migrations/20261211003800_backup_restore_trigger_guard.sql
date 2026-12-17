-- Prevent commission/session triggers from firing during admin_restore_gym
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
  IF current_setting('app.is_restoring', true) = 'true' THEN
    RETURN NEW;
  END IF;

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
  IF current_setting('app.is_restoring', true) = 'true' THEN
    RETURN NEW;
  END IF;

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
